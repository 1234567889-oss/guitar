import ts from "typescript-eslint";
export default ts.config(...ts.configs.recommended, {
  rules: {
    "no-empty": "error",
    "no-constant-condition": "error",
    "no-debugger": "error",
    "no-unreachable": "error",
  },
});
