import { buildSchema, parse, validate } from "graphql";
import { aliasLimitRule, depthLimitRule, fieldLimitRule } from "./graphql-guard";

const schema = buildSchema(`
  type Query { ping: String }
  type Mutation { login(email: String!, password: String!): String }
`);

describe("GraphQL guards", () => {
  it("rejects aliased login mutations", () => {
    const document = parse(`mutation { a: login(email: "a@example.com", password: "x") b: login(email: "a@example.com", password: "y") }`);
    const errors = validate(schema, document, [aliasLimitRule]);
    expect(errors.map((error) => error.message)).toContain("Mutation login cannot be aliased");
  });

  it("allows ordinary aliases used by the dashboard", () => {
    const document = parse(`query { first: ping second: ping }`);
    expect(validate(schema, document, [aliasLimitRule, depthLimitRule, fieldLimitRule])).toEqual([]);
  });
});
