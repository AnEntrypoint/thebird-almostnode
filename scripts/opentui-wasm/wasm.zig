const std = @import("std");

const yoga_sources = [_][]const u8{
    "yoga/YGConfig.cpp",
    "yoga/YGEnums.cpp",
    "yoga/YGNode.cpp",
    "yoga/YGNodeLayout.cpp",
    "yoga/YGNodeStyle.cpp",
    "yoga/YGPixelGrid.cpp",
    "yoga/YGValue.cpp",
    "yoga/algorithm/AbsoluteLayout.cpp",
    "yoga/algorithm/Baseline.cpp",
    "yoga/algorithm/Cache.cpp",
    "yoga/algorithm/CalculateLayout.cpp",
    "yoga/algorithm/FlexLine.cpp",
    "yoga/algorithm/PixelGrid.cpp",
    "yoga/config/Config.cpp",
    "yoga/debug/AssertFatal.cpp",
    "yoga/debug/Log.cpp",
    "yoga/event/event.cpp",
    "yoga/node/LayoutResults.cpp",
    "yoga/node/Node.cpp",
};

pub fn build(b: *std.Build) void {
    const optimize: std.lang.Optimize = .fast;
    const target = b.resolveTargetQuery(.{ .cpu_arch = .wasm32, .os_tag = .wasi, .abi = .musl, .cpu_features_add = std.Target.wasm.featureSet(&.{ .atomics, .bulk_memory }) });
    const module = b.createModule(.{
        .root_source_file = b.path("src/lib.zig"),
        .target = target,
        .optimize = optimize,
        .single_threaded = true,
        .link_libc = true,
        .strip = true,
    });
    const build_options = b.addOptions();
    build_options.addOption(bool, "gpa_safe_stats", false);
    module.addOptions("build_options", build_options);
    const ghostty_options = b.addOptions();
    ghostty_options.addOption(bool, "available", false);
    module.addOptions("ghostty_vt_options", ghostty_options);

    const yoga_dep = b.dependency("yoga", .{});

    const miniaudio = b.addTranslateC(.{ .root_source_file = b.path("src/vendor/miniaudio/miniaudio.h"), .target = target, .optimize = optimize });
    miniaudio.addIncludePath(b.path("src"));
    module.addImport("miniaudio", miniaudio.createModule());
    const yoga_translate = b.addTranslateC(.{ .root_source_file = b.path("src/yoga-bridge.h"), .target = target, .optimize = optimize });
    yoga_translate.addIncludePath(yoga_dep.path(""));
    module.addImport("yoga", yoga_translate.createModule());
    const header = b.addTranslateC(.{ .root_source_file = b.path("include/opentui.h"), .target = target, .optimize = optimize });
    module.addImport("context_abi_c", header.createModule());

    if (b.lazyDependency("uucode", .{
        .target = target,
        .optimize = optimize,
        .fields = @as([]const []const u8, &.{ "grapheme_break", "east_asian_width", "general_category", "is_default_ignorable" }),
        .fields_1 = @as([]const []const u8, &.{"wcwidth_zero_in_grapheme"}),
    })) |uucode| module.addImport("uucode", uucode.module("uucode"));

    module.link_libcpp = true;
    module.addIncludePath(yoga_dep.path(""));
    const cxx = &[_][]const u8{ "-std=c++20", "-fno-exceptions", "-frtti", "-fvisibility-inlines-hidden" };
    module.addCSourceFiles(.{ .root = yoga_dep.path(""), .files = &yoga_sources, .flags = cxx });
    module.addCSourceFile(.{ .file = b.path("src/yoga-bridge.cpp"), .flags = cxx });

    module.addIncludePath(b.path("src"));
    module.addCSourceFile(.{ .file = b.path("src/video-shim.c"), .flags = &.{ "-std=c11", "-DOTV_NO_FFMPEG" } });
    module.addCSourceFile(.{ .file = b.path("src/page-memory.c"), .flags = &.{"-std=c11"} });

    const exe = b.addExecutable(.{ .name = "opentui", .root_module = module });
    exe.entry = .disabled;
    exe.rdynamic = true;
    exe.import_table = true;
    exe.wasi_exec_model = .reactor;
    b.installArtifact(exe);
}
