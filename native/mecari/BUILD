# Built as the //calliope package inside a pinned Mecari checkout (see
# native/build.sh), because Mecari's module overrides only apply when it is
# the root module.

load("@rules_cc//cc:cc_binary.bzl", "cc_binary")
load("@rules_cc//cc:cc_library.bzl", "cc_library")
load("@rules_cc//cc:cc_test.bzl", "cc_test")

cc_library(
    name = "shim",
    srcs = ["calliope_mecari.cc"],
    hdrs = ["calliope_mecari.h"],
    deps = [
        "//mecari:analyzer_diagnostics",
        "//mecari:input_normalization",
        "//mecari:japanese_analyzer_linear",
        "//mecari:japanese_analyzer_linear_resources",
        "//mecari:japanese_lattice_mecari",
        "//mecari:japanese_lattice_populator_cc_fbs",
        "//mecari:japanese_model_linear_cc_fbs",
        "//mecari:japanese_node_mecari",
        "//mecari:util",
        "//mecari/web_demo:wasm_icu_init",
        "@abseil-cpp//absl/status",
        "@abseil-cpp//absl/status:status_macros",
        "@abseil-cpp//absl/status:statusor",
        "@abseil-cpp//absl/strings",
        "@abseil-cpp//absl/strings:str_format",
        "@abseil-cpp//absl/strings:string_view",
        "@flatbuffers//:runtime_cc",
    ],
    alwayslink = True,
)

cc_binary(
    name = "libcalliope_mecari.so",
    additional_linker_inputs = ["exports.lds"],
    linkopts = [
        "-Wl,--version-script=$(location exports.lds)",
        # libc++/libc++abi/libunwind are shipped next to the shim (build.sh).
        "-Wl,-rpath,$$ORIGIN",
    ],
    linkshared = True,
    deps = [":shim"],
)

cc_test(
    name = "calliope_mecari_test",
    srcs = ["calliope_mecari_test.cc"],
    deps = [
        ":shim",
        "@googletest//:gtest_main",
    ],
)
