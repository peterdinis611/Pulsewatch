import {
  GraphQLError,
  Kind,
  parse,
  validate,
  type DocumentNode,
  type GraphQLSchema,
  type ValidationRule,
} from "graphql";

const SENSITIVE_MUTATIONS = new Set(["login", "register", "changePassword", "addTeamMember"]);
const MAX_DEPTH = 8;
const MAX_ALIASES = 12;
const MAX_FIELDS = 220;

export const depthLimitRule: ValidationRule = (context) => ({
  OperationDefinition(node) {
    let depth = 0;
    let max = 0;
    const walk = (
      selections: readonly { kind: string; selectionSet?: { selections: readonly unknown[] } }[],
    ) => {
      depth += 1;
      max = Math.max(max, depth);
      for (const selection of selections) {
        if (selection.selectionSet) {
          walk(selection.selectionSet.selections as typeof selections);
        }
      }
      depth -= 1;
    };
    walk(node.selectionSet.selections as never);
    if (max > MAX_DEPTH) {
      context.reportError(new GraphQLError(`Query depth ${max} exceeds limit ${MAX_DEPTH}`));
    }
  },
});

export const aliasLimitRule: ValidationRule = (context) => ({
  OperationDefinition(node) {
    let aliases = 0;
    const sensitive = new Map<string, number>();
    const visit = (
      selections: readonly {
        kind: string;
        alias?: { value: string };
        name?: { value: string };
        selectionSet?: { selections: readonly unknown[] };
      }[],
    ) => {
      for (const selection of selections) {
        if (selection.kind === Kind.FIELD) {
          if (selection.alias) {
            aliases += 1;
          }
          const name = selection.name?.value;
          if (name && SENSITIVE_MUTATIONS.has(name)) {
            sensitive.set(name, (sensitive.get(name) ?? 0) + 1);
          }
        }
        if (selection.selectionSet) {
          visit(selection.selectionSet.selections as typeof selections);
        }
      }
    };
    visit(node.selectionSet.selections as never);
    if (aliases > MAX_ALIASES) {
      context.reportError(new GraphQLError(`Too many GraphQL aliases in one request`));
    }
    for (const [name, count] of sensitive) {
      if (count > 1) {
        context.reportError(new GraphQLError(`Mutation ${name} cannot be aliased`));
      }
    }
  },
});

export const fieldLimitRule: ValidationRule = (context) => ({
  OperationDefinition(node) {
    let fields = 0;
    const visit = (
      selections: readonly { kind: string; selectionSet?: { selections: readonly unknown[] } }[],
    ) => {
      for (const selection of selections) {
        if (selection.kind === Kind.FIELD) {
          fields += 1;
        }
        if (selection.selectionSet) {
          visit(selection.selectionSet.selections as typeof selections);
        }
      }
    };
    visit(node.selectionSet.selections as never);
    if (fields > MAX_FIELDS) {
      context.reportError(new GraphQLError(`Too many GraphQL fields in one request`));
    }
  },
});

export const publicValidationRules: ValidationRule[] = [depthLimitRule, aliasLimitRule, fieldLimitRule];

export function assertSafeGraphqlDocument(schema: GraphQLSchema, source: string): DocumentNode {
  const document = parse(source);
  const errors = validate(schema, document, publicValidationRules);
  if (errors.length > 0) {
    throw errors[0];
  }
  return document;
}
