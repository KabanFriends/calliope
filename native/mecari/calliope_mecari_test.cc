#include "calliope/calliope_mecari.h"

#include <cstdlib>
#include <memory>
#include <string>

#include "gtest/gtest.h"

namespace {

struct StringDeleter {
  void operator()(char* s) const { calliope_mecari_free_string(s); }
};
using OwnedString = std::unique_ptr<char, StringDeleter>;

struct MecariDeleter {
  void operator()(CalliopeMecari* m) const { calliope_mecari_close(m); }
};
using OwnedMecari = std::unique_ptr<CalliopeMecari, MecariDeleter>;

TEST(CalliopeMecariTest, OpenMissingFileReportsError) {
  char* error = nullptr;
  OwnedMecari mecari(calliope_mecari_open("/nonexistent.bin", &error));
  OwnedString owned_error(error);
  EXPECT_EQ(mecari, nullptr);
  ASSERT_NE(error, nullptr);
  EXPECT_NE(std::string(error).find("/nonexistent.bin"), std::string::npos);
}

TEST(CalliopeMecariTest, AnalyzeNullHandleReturnsErrorJson) {
  OwnedString json(calliope_mecari_analyze(nullptr, "テスト"));
  EXPECT_EQ(std::string(json.get()).rfind("{\"error\":", 0), 0u);
}

class WithModelTest : public testing::Test {
 protected:
  void SetUp() override {
    const char* path = std::getenv("CALLIOPE_MECARI_MODEL");
    if (path == nullptr) GTEST_SKIP() << "CALLIOPE_MECARI_MODEL not set";
    char* error = nullptr;
    mecari_.reset(calliope_mecari_open(path, &error));
    OwnedString owned_error(error);
    ASSERT_NE(mecari_, nullptr) << error;
  }

  std::string Analyze(const char* text) {
    OwnedString json(calliope_mecari_analyze(mecari_.get(), text));
    return json.get();
  }

  OwnedMecari mecari_;
};

TEST_F(WithModelTest, PredictsPronunciationAndAccentPhrase) {
  const std::string json = Analyze("東京");
  EXPECT_NE(json.find("\"pron\":\"とーきょー\""), std::string::npos) << json;
  EXPECT_NE(json.find("\"phraseStart\":true"), std::string::npos) << json;
}

TEST_F(WithModelTest, EmptyInputYieldsNoTokens) {
  EXPECT_EQ(Analyze("   "), "{\"tokens\":[]}");
}

TEST_F(WithModelTest, EscapesQuotesInSurface) {
  const std::string json = Analyze("「\"」");
  EXPECT_EQ(json.rfind("{\"tokens\":[", 0), 0u) << json;
  EXPECT_EQ(json.find("\"surface\":\"\"\""), std::string::npos) << json;
}

}  // namespace
