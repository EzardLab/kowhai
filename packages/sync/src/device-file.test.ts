import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { decodeDeviceFile, deviceFileName, deviceIdFromFileName, encodeDeviceFile, isValidDeviceId } from "./device-file";

describe("device file names", () => {
  it("round-trips every valid device id", () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[A-Za-z0-9_-]{1,64}$/), (id) => {
        expect(deviceIdFromFileName(deviceFileName(id))).toBe(id);
      }),
    );
  });

  it("rejects ids that could escape the name pattern", () => {
    for (const id of ["", "a/b", "a.b", "..", "a b", "x".repeat(65), "é"]) {
      expect(isValidDeviceId(id)).toBe(false);
      expect(() => deviceFileName(id)).toThrow(RangeError);
    }
  });

  it("ignores names that are not device files", () => {
    for (const name of ["notes.txt", "device-.kowhai", "device-a.kowhai.tmp", "Device-a.kowhai", "device-a/b.kowhai"]) {
      expect(deviceIdFromFileName(name)).toBeUndefined();
    }
  });
});

describe("device file content", () => {
  it("round-trips any update bytes", () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 256 }), (update) => {
        expect(decodeDeviceFile(encodeDeviceFile(update))).toEqual(update);
      }),
    );
  });

  it("refuses bytes without the Kowhai header", () => {
    expect(decodeDeviceFile(new Uint8Array([1, 2, 3, 4, 5]))).toBeUndefined();
    expect(decodeDeviceFile(new Uint8Array([0x4b, 0x57]))).toBeUndefined();
  });
});
