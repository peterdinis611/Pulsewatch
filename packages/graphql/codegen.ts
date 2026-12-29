import type { CodegenConfig } from "@graphql-codegen/cli";

const scalars = {
  DateTime: "string",
  JSON: "unknown",
};

const config: CodegenConfig = {
  overwrite: true,
  generates: {
    "src/generated/api-public.ts": {
      schema: "schema/api.public.graphql",
      plugins: ["typescript"],
      config: { scalars, enumsAsTypes: true },
    },
    "src/generated/api-internal.ts": {
      schema: "schema/api.internal.graphql",
      plugins: ["typescript"],
      config: { scalars, enumsAsTypes: true },
    },
    "src/generated/notifier.ts": {
      schema: "schema/notifier.graphql",
      plugins: ["typescript"],
      config: { scalars, enumsAsTypes: true },
    },
  },
};

export default config;
