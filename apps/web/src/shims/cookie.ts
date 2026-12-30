import * as cookieModule from "cookie/dist/index.js";

type CookieApi = {
  parse: (typeof import("cookie"))["parse"];
  serialize: (typeof import("cookie"))["serialize"];
  parseCookie: (typeof import("cookie"))["parseCookie"];
  stringifyCookie: (typeof import("cookie"))["stringifyCookie"];
  parseSetCookie: (typeof import("cookie"))["parseSetCookie"];
  stringifySetCookie: (typeof import("cookie"))["stringifySetCookie"];
};

const cookie = ((cookieModule as { default?: CookieApi }).default ?? cookieModule) as CookieApi;

export const parse = cookie.parse;
export const serialize = cookie.serialize;
export const parseCookie = cookie.parseCookie;
export const stringifyCookie = cookie.stringifyCookie;
export const parseSetCookie = cookie.parseSetCookie;
export const stringifySetCookie = cookie.stringifySetCookie;
export default cookie;
