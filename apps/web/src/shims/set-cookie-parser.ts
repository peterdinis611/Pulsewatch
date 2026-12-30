import parserModule from "set-cookie-parser/lib/set-cookie.js";

type CookieMap = Record<string, string>;

type ParserApi = {
  (cookieHeader: string | string[], options?: { decodeValues?: boolean; map?: boolean; silent?: boolean }): CookieMap | CookieMap[];
  parse: ParserApi;
  parseString: (individualSetCookieHeader: string, options?: { decodeValues?: boolean; silent?: boolean }) => CookieMap;
  splitCookiesString: (cookiesString: string | string[]) => string[];
};

const parser = parserModule as unknown as ParserApi;

export default parser;
export const parse = parser;
export const parseString = parser.parseString;
export const splitCookiesString = parser.splitCookiesString;
