const std = @import("std");
const builtin = @import("builtin");

pub fn Value(comptime T: type) type {
    return struct {
        raw: T,
        const Self = @This();
        pub fn init(value: T) Self {
            return .{ .raw = value };
        }
        pub fn load(self: *const Self, _: std.lang.AtomicOrder) T {
            return self.raw;
        }
        pub fn store(self: *Self, value: T, _: std.lang.AtomicOrder) void {
            self.raw = value;
        }
        pub fn fetchAdd(self: *Self, operand: T, _: std.lang.AtomicOrder) T {
            const previous = self.raw;
            self.raw +%= operand;
            return previous;
        }
        pub fn cmpxchgWeak(self: *Self, expected: T, value: T, _: std.lang.AtomicOrder, _: std.lang.AtomicOrder) ?T {
            if (self.raw != expected) return self.raw;
            self.raw = value;
            return null;
        }
    };
}

pub fn add(pointer: *u64, operand: u64) u64 {
    const previous = pointer.*;
    pointer.* +%= operand;
    return previous;
}

pub fn spawn(config: std.Thread.SpawnConfig, comptime function: anytype, args: anytype) std.Thread.SpawnError!std.Thread {
    if (comptime builtin.single_threaded) return error.Unexpected;
    return std.Thread.spawn(config, function, args);
}
