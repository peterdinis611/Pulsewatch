declare module "set-cookie-parser/lib/set-cookie.js" {
  const parser: {
    (cookieHeader: string | string[], options?: { decodeValues?: boolean; map?: boolean; silent?: boolean }): unknown;
    parse: unknown;
    parseString: unknown;
    splitCookiesString: unknown;
  };
  export default parser;
}

declare module "cookie/dist/index.js" {
  export * from "cookie";
  const cookie: typeof import("cookie");
  export default cookie;
}
