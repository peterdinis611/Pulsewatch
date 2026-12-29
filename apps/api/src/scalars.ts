import { GraphQLScalarType, Kind } from "graphql";
import { sanitizeJson } from "./json-safe";

export const dateTimeScalar = new GraphQLScalarType({
  name: "DateTime",
  serialize(value: unknown): string {
    if (value instanceof Date) {
      return value.toISOString();
    }
    if (typeof value === "string") {
      return value;
    }
    throw new TypeError("DateTime must be a Date or ISO string");
  },
  parseValue(value: unknown): Date {
    if (typeof value !== "string") {
      throw new TypeError("DateTime must be an ISO string");
    }
    return new Date(value);
  },
  parseLiteral(ast): Date {
    if (ast.kind !== Kind.STRING) {
      throw new TypeError("DateTime must be an ISO string");
    }
    return new Date(ast.value);
  },
});

export const jsonScalar = new GraphQLScalarType({
  name: "JSON",
  serialize(value: unknown): unknown {
    return sanitizeJson(value);
  },
  parseValue(value: unknown): unknown {
    return sanitizeJson(value);
  },
});
