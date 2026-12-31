import { OSError } from './core.js';

const unavailable = () => {
  throw new OSError('ctypes is not available on this platform');
};
export const WinDLL = unavailable;
export const CDLL = unavailable;
export const windll = undefined;
export const POINTER = (type) => ({ pointer: type });
export const WINFUNCTYPE = () => unavailable;
export const CFUNCTYPE = () => unavailable;
export const byref = (x) => ({ _obj: x });
export const c_int = 'c_int';
export const c_uint32 = 'c_uint32';
export const c_void_p = 'c_void_p';
export const c_ubyte = 'c_ubyte';
export const c_wchar_p = 'c_wchar_p';
export const create_string_buffer = unavailable;
export const create_unicode_buffer = (init) => ({ value: typeof init === 'string' ? init : '' });
export const get_last_error = () => 0;
export const WinError = unavailable;
export class Structure {}
const DWORD = (value = 0) => ({ value: Number(value) >>> 0 });
const POINT = (x = 0, y = 0) => ({ x, y });
export const wintypes = { BOOL: 'BOOL', DWORD, HANDLE: 'HANDLE', HWND: 'HWND', LONG: 'LONG', LPARAM: 'LPARAM', LPCWSTR: 'LPCWSTR', LPWSTR: 'LPWSTR', POINT, RECT: 'RECT', UINT: 'UINT', WORD: 'WORD', BYTE: 'BYTE' };
