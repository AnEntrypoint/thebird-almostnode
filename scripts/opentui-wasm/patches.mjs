const spawn = (import_) => [`std.Thread.spawn(`, `@import("${import_}").spawn(`];

export const PATCHES = [
  ['src/yoga-bridge.cpp', '  try {\n    operation();\n    return OT_YOGA_OK;\n  } catch (const std::bad_alloc&) {\n    return OT_YOGA_OUT_OF_MEMORY;\n  } catch (...) {\n    return OT_YOGA_EXCEPTION;\n  }\n', '  operation();\n  return OT_YOGA_OK;\n'],
  ['src/yoga-bridge.cpp', '  try {\n    return std::vsnprintf(reinterpret_cast<char*>(out), capacity, format, args);\n  } catch (...) {\n    return -1;\n  }\n', '  return std::vsnprintf(reinterpret_cast<char*>(out), capacity, format, args);\n'],
  ['zig-deps/yoga/yoga/algorithm/CalculateLayout.cpp', '      try {\n        memo->entries.resize(node->getChildCount());\n      } catch (const std::bad_alloc&) {\n        on = false;\n      }\n', '      memo->entries.resize(node->getChildCount());\n'],
  ['src/scene-record.zig', '    std.debug.assert(@sizeOf(usize) >= 8); // commandSize adds up to four u32 lengths.\n', ''],
  ['src/context-abi.zig', '    if (@sizeOf(usize) != 8) @compileError("The OpenTUI C ABI requires a 64-bit target");\n', ''],
  ['src/utils.zig', 'var paint_clock = std.atomic.Value(u64).init(0);', 'var paint_clock = @import("single.zig").Value(u64).init(0);'],
  ['src/context-handles.zig', 'var last_context_id: std.atomic.Value(u64) = .init(0);', 'var last_context_id: @import("single.zig").Value(u64) = .init(0);'],
  ['src/audio.zig', /@atomicRmw\(u64, ([^,]+), \.Add, ([^,]+), \.monotonic\)/g, '@import("single.zig").add($1, $2)', 6],
  ['src/audio.zig', /@atomicLoad\(u64, &([^,]+), \.monotonic\)/g, '$1', 9],
  ['src/audio.zig', ...spawn('single.zig'), 2],
  ['src/video.zig', ...spawn('single.zig'), 2],
  ['src/stdout-writer.zig', 'self.runner.thread = std.Thread.spawn(', 'self.runner.thread = @import("single.zig").spawn('],
  ['src/clipboard/host.zig', ...spawn('../single.zig'), 2],
  ['src/clipboard/host.zig', 'else => @compileError("Unsupported clipboard worker target"),', 'else => true,'],
];
