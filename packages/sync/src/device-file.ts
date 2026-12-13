const prefix = "device-";
const suffix = ".kowhai";
const magic = new Uint8Array([0x4b, 0x57, 0x59, 0x31]);
const deviceIdPattern = /^[A-Za-z0-9_-]{1,64}$/;

export function isValidDeviceId(deviceId: string): boolean {
  return deviceIdPattern.test(deviceId);
}

export function deviceFileName(deviceId: string): string {
  if (!isValidDeviceId(deviceId)) {
    throw new RangeError(`Device id must be 1 to 64 letters, digits, "_" or "-": ${deviceId}`);
  }
  return `${prefix}${deviceId}${suffix}`;
}

export function deviceIdFromFileName(name: string): string | undefined {
  if (!name.startsWith(prefix) || !name.endsWith(suffix)) {
    return undefined;
  }
  const id = name.slice(prefix.length, name.length - suffix.length);
  return isValidDeviceId(id) ? id : undefined;
}

export function encodeDeviceFile(update: Uint8Array): Uint8Array {
  const bytes = new Uint8Array(magic.length + update.length);
  bytes.set(magic, 0);
  bytes.set(update, magic.length);
  return bytes;
}

export function decodeDeviceFile(bytes: Uint8Array): Uint8Array | undefined {
  if (bytes.length < magic.length || magic.some((value, index) => bytes[index] !== value)) {
    return undefined;
  }
  return bytes.subarray(magic.length);
}
