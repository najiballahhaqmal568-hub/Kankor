export function utf8Bytes(text: string): Uint8Array;
export function sha256Sync(input: string | Uint8Array): string;
export function sha256(input: string | Uint8Array): Promise<string>;
