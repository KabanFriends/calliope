#include "calliope/calliope_mecari.h"

#include <fcntl.h>
#include <sys/mman.h>
#include <sys/stat.h>
#include <unistd.h>

#include <cerrno>
#include <cstdlib>
#include <cstring>
#include <optional>
#include <string>
#include <utility>
#include <vector>

#include "absl/status/status.h"
#include "absl/status/status_macros.h"
#include "absl/status/statusor.h"
#include "absl/strings/str_cat.h"
#include "absl/strings/str_format.h"
#include "absl/strings/string_view.h"
#include "flatbuffers/flatbuffer_builder.h"
#include "flatbuffers/verifier.h"
#include "mecari/analyzer_diagnostics.h"
#include "mecari/input_normalization.h"
#include "mecari/japanese_analyzer_linear.h"
#include "mecari/japanese_analyzer_linear_resources.h"
#include "mecari/japanese_lattice_mecari.h"
#include "mecari/japanese_lattice_populator.lite.fbs.h"
#include "mecari/japanese_model_linear.lite.fbs.h"
#include "mecari/japanese_node_mecari.h"
#include "mecari/util.h"
#include "mecari/web_demo/wasm_icu_init.h"

namespace {

using Analyzer = mecari::JapaneseAnalyzerLinear<mecari::JapaneseLatticeMecari>;

class MappedFile {
 public:
  static absl::StatusOr<MappedFile> Open(const char* path) {
    const int fd = ::open(path, O_RDONLY | O_CLOEXEC);
    if (fd < 0) {
      return absl::NotFoundError(
          absl::StrCat("open ", path, ": ", std::strerror(errno)));
    }
    struct stat st;
    if (::fstat(fd, &st) != 0) {
      const int err = errno;
      ::close(fd);
      return absl::InternalError(
          absl::StrCat("fstat ", path, ": ", std::strerror(err)));
    }
    const size_t size = static_cast<size_t>(st.st_size);
    if (size == 0) {
      ::close(fd);
      return absl::InvalidArgumentError(absl::StrCat(path, " is empty"));
    }
    void* data = ::mmap(nullptr, size, PROT_READ, MAP_PRIVATE, fd, 0);
    const int err = errno;
    ::close(fd);
    if (data == MAP_FAILED) {
      return absl::InternalError(
          absl::StrCat("mmap ", path, ": ", std::strerror(err)));
    }
    return MappedFile(data, size);
  }

  MappedFile(MappedFile&& other) noexcept
      : data_(std::exchange(other.data_, nullptr)),
        size_(std::exchange(other.size_, 0)) {}
  MappedFile& operator=(MappedFile&&) = delete;
  ~MappedFile() {
    if (data_ != nullptr) ::munmap(data_, size_);
  }

  const uint8_t* data() const { return static_cast<const uint8_t*>(data_); }
  size_t size() const { return size_; }

 private:
  MappedFile(void* data, size_t size) : data_(data), size_(size) {}

  void* data_;
  size_t size_;
};

absl::Status VerifyModel(const MappedFile& file) {
  if (file.size() < flatbuffers::FlatBufferBuilder::kFileIdentifierLength + 4) {
    return absl::InvalidArgumentError("Model file is too small");
  }
  const absl::string_view identifier(
      flatbuffers::GetBufferIdentifier(file.data()),
      flatbuffers::FlatBufferBuilder::kFileIdentifierLength);
  if (identifier !=
      mecari::JapaneseAnalyzerWithLinearNodeAndAccentScorerDataIdentifier()) {
    return absl::InvalidArgumentError(
        "Not a Mecari pitch model (use a *_pitch.bin model, decompressed)");
  }
  flatbuffers::Verifier::Options opts;
  opts.max_tables = 10'000'000;
  flatbuffers::Verifier verifier(file.data(), file.size(), opts);
  if (!mecari::VerifyJapaneseAnalyzerWithLinearNodeAndAccentScorerDataBuffer(
          verifier)) {
    return absl::InvalidArgumentError("Model FlatBuffer failed verification");
  }
  const auto* model =
      mecari::GetJapaneseAnalyzerWithLinearNodeAndAccentScorerData(
          file.data());
  const auto* populator = model->lattice_populator_nested_root();
  if (populator == nullptr || populator->dictionary_nested_root() == nullptr ||
      populator->suffix_word_verbalizer_nested_root() == nullptr ||
      model->node_scorer_nested_root() == nullptr ||
      model->accent_scorer_nested_root() == nullptr) {
    return absl::InvalidArgumentError("Model is missing required tables");
  }
  return absl::OkStatus();
}

char* CopyToMalloc(absl::string_view s) {
  char* out = static_cast<char*>(std::malloc(s.size() + 1));
  if (out == nullptr) return nullptr;
  std::memcpy(out, s.data(), s.size());
  out[s.size()] = '\0';
  return out;
}

void AppendJsonString(std::string& out, absl::string_view s) {
  out += '"';
  for (const unsigned char c : s) {
    switch (c) {
      case '"':
        out += "\\\"";
        break;
      case '\\':
        out += "\\\\";
        break;
      default:
        if (c < 0x20) {
          absl::StrAppendFormat(&out, "\\u%04x", c);
        } else {
          out += static_cast<char>(c);
        }
    }
  }
  out += '"';
}

std::string ErrorJson(const absl::Status& status) {
  std::string out = "{\"error\":";
  AppendJsonString(out, status.ToString());
  out += '}';
  return out;
}

}  // namespace

struct CalliopeMecari {
  // Declared before `analyzer` so the mapping outlives it.
  MappedFile model;
  Analyzer analyzer;
};

namespace {

absl::StatusOr<CalliopeMecari*> Open(const char* model_path) {
  // BCR @icu otherwise locates its data through Bazel runfiles, which do not
  // exist when this library is dlopen'ed by Bun.
  ABSL_RETURN_IF_ERROR(mecari::web_demo::EnsureIcuDataInitialized());
  ABSL_ASSIGN_OR_RETURN(MappedFile file, MappedFile::Open(model_path));
  ABSL_RETURN_IF_ERROR(VerifyModel(file));
  ABSL_ASSIGN_OR_RETURN(
      mecari::OwnedJapaneseAnalyzerLinearResources resources,
      mecari::OwnedJapaneseAnalyzerLinearResources::BuildFromRoot(
          static_cast<const void*>(file.data())));
  auto* mecari =
      new CalliopeMecari{std::move(file), Analyzer(std::move(resources))};
  if (absl::Status status = mecari->analyzer.status(); !status.ok()) {
    delete mecari;
    return status;
  }
  return mecari;
}

absl::StatusOr<std::string> Analyze(const Analyzer& analyzer,
                                    absl::string_view text) {
  ABSL_ASSIGN_OR_RETURN(const std::string normalized,
                        mecari::NormalizeAndRewrite(text));
  const absl::string_view input =
      mecari_util::StripTrailingWhitespace(normalized);
  std::string out = "{\"tokens\":[";
  if (!input.empty()) {
    mecari::AnalyzerDiagnostics diagnostics;
    mecari::JapaneseLatticeMecari lattice;
    ABSL_ASSIGN_OR_RETURN(std::vector<mecari::JapaneseNodeMecari*> path,
                          analyzer.Analyze(input, &lattice, &diagnostics));
    ABSL_RETURN_IF_ERROR(analyzer.PredictAccents(&lattice, path, &diagnostics));
    bool first_token = true;
    for (const mecari::JapaneseNodeMecari* node : path) {
      if (!first_token) out += ',';
      first_token = false;
      out += "{\"surface\":";
      AppendJsonString(out, node->surface());
      out += ",\"parts\":[";
      bool first_part = true;
      for (const auto& subnode : node->subnodes) {
        if (!first_part) out += ',';
        first_part = false;
        out += "{\"pron\":";
        AppendJsonString(out, subnode.pron());
        out += ",\"accent\":";
        if (const auto accent = subnode.accent(); accent.has_value()) {
          absl::StrAppend(&out, "{\"phraseStart\":",
                          accent->phrase_start ? "true" : "false",
                          ",\"downPitch\":", accent->type, "}");
        } else {
          out += "null";
        }
        out += '}';
      }
      out += "]}";
    }
  }
  out += "]}";
  return out;
}

}  // namespace

extern "C" {

CalliopeMecari* calliope_mecari_open(const char* model_path, char** error_out) {
  if (error_out != nullptr) *error_out = nullptr;
  absl::StatusOr<CalliopeMecari*> mecari =
      model_path == nullptr
          ? absl::InvalidArgumentError("model_path must not be NULL")
          : Open(model_path);
  if (!mecari.ok()) {
    if (error_out != nullptr) {
      *error_out = CopyToMalloc(mecari.status().ToString());
    }
    return nullptr;
  }
  return *mecari;
}

void calliope_mecari_close(CalliopeMecari* mecari) { delete mecari; }

char* calliope_mecari_analyze(const CalliopeMecari* mecari, const char* text) {
  if (mecari == nullptr || text == nullptr) {
    return CopyToMalloc(
        ErrorJson(absl::InvalidArgumentError("mecari and text must not be NULL")));
  }
  absl::StatusOr<std::string> json = Analyze(mecari->analyzer, text);
  return CopyToMalloc(json.ok() ? *json : ErrorJson(json.status()));
}

void calliope_mecari_free_string(char* str) { std::free(str); }

}  // extern "C"
