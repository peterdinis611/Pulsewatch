const preset = require("@pulsewatch/config/jest.preset.cjs");

/** @type {import('jest').Config} */
module.exports = {
  ...preset,
  rootDir: ".",
};
