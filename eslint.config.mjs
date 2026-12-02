import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import tseslint from "typescript-eslint";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Stricter, type-aware rules for the List agent and list-upload code.
  {
    files: [
      "src/agents/**/*.ts",
      "src/lib/list-uploads/**/*.ts",
      "src/lib/invitations/**/*.ts",
      "src/lib/email-outbox/**/*.ts",
      "src/app/api/email-outbox/**/*.ts",
      "tests/email-outbox/**/*.ts",
      "src/components/ListUpload/**/*.{ts,tsx}",
      "src/app/api/superadmin/list-uploads/**/*.ts",
      "src/app/superadmin/partners/invitations/upload/**/*.tsx",
      "tests/agents/**/*.ts",
      "tests/list-uploads/**/*.ts",
      "src/lib/auth/**/*.ts",
      "src/app/api/superadmin/logins/**/*.ts",
      "src/app/superadmin/credentials/**/*.{ts,tsx}",
      "tests/auth/**/*.ts",
      "src/lib/assessment-links.ts",
      "tests/assessment-links/**/*.ts",
      "scripts/list-agent/**/*.mts",
      "src/lib/chat/**/*.ts",
      "src/app/api/superadmin/chat/**/*.ts",
      "src/components/Chat/**/*.{ts,tsx}",
      "tests/chat/**/*.ts",
      "src/lib/mcp/**/*.ts",
      "src/app/api/mcp/**/*.ts",
      "src/app/.well-known/**/*.ts",
      "src/app/oauth/**/*.{ts,tsx}",
      "src/app/superadmin/assistant/**/*.{ts,tsx}",
      "tests/mcp/**/*.ts",
      "src/lib/supplier-login/**/*.ts",
      "src/app/api/invitation/[[]slug]/login/**/*.ts",
      "src/components/invitation/SupplierLogin.tsx",
      "src/components/invitation/SignOutButton.tsx",
      "src/components/invitation/SectionNav.tsx",
      "src/components/invitation/ReviewStep.tsx",
      "src/lib/assessment/**/*.ts",
      "tests/assessment/**/*.ts",
      "src/components/invitation/upload-file.ts",
      "src/lib/supplier-uploads/**/*.ts",
      "tests/supplier-uploads/**/*.ts",
      "src/app/api/invitation/[[]slug]/upload/start/**/*.ts",
      "src/app/api/invitation/[[]slug]/upload/finish/**/*.ts",
      "tests/supplier-login/**/*.ts",
      "src/lib/email/invitation-template.ts",
      "tests/email/**/*.ts",
      "src/lib/supplier-help/**/*.ts",
      "src/app/api/invitation/[[]slug]/help/**/*.ts",
      "src/app/api/superadmin/supplier-help/**/*.ts",
      "src/app/superadmin/partners/help/**/*.tsx",
      "src/components/SupplierHelp/**/*.{ts,tsx}",
      "src/components/invitation/HelpChat.tsx",
      "tests/supplier-help/**/*.ts",
      "src/lib/existing-suppliers/**/*.ts",
      "src/app/api/invitation/[[]slug]/copy/**/*.ts",
      "src/components/invitation/CopyChoice.tsx",
      "tests/existing-suppliers/**/*.ts",
      "src/lib/reminders/**/*.ts",
      "src/lib/email/layout.ts",
      "src/lib/email/reminder-template.ts",
      "src/components/Reminders/**/*.tsx",
      "src/app/api/superadmin/invitations/[[]id]/reminders/**/*.ts",
      "tests/reminders/**/*.ts",
    ],
    extends: [tseslint.configs.strictTypeChecked],
    languageOptions: {
      parserOptions: { project: "./tsconfig.strict.json", tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      // Numbers in template strings and `() => setState(x)` handlers are fine.
      "@typescript-eslint/restrict-template-expressions": ["error", { allowNumber: true }],
      "@typescript-eslint/no-confusing-void-expression": ["error", { ignoreArrowShorthand: true }],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
