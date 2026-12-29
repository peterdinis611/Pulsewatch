import base from "@pulsewatch/config/eslint";

export default [
  ...base,
  {
    files: ["**/*.ts"],
    rules: {
      "@typescript-eslint/consistent-type-imports": "off",
    },
  },
];
