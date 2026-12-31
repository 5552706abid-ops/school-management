/* STANDALONE ADAPTER (the only client SDK replacement):
   - SafeAreaTopScrim replaces @hatch/space-sdk/client's component.
   - FIELDS replaces the @hatch/space-sdk/fields actionFields macro,
     carrying the same input limits as the server action schemas in
     server/src/actions.ts (unifiedLogin / saveOfficeUser). */
export function SafeAreaTopScrim({ backgroundColor }: { backgroundColor?: string }) {
  return (
    <div
      aria-hidden="true"
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        height: "env(safe-area-inset-top, 0px)",
        backgroundColor: backgroundColor ?? "var(--bg)",
        zIndex: 50,
        pointerEvents: "none",
      }}
    />
  );
}

export const FIELDS = {
  unifiedLogin: {
    username: { maxLength: 60 },
    password: { maxLength: 100 },
  },
  saveOfficeUser: {
    name: { maxLength: 80 },
    username: { maxLength: 40 },
    password: { maxLength: 100 },
  },
} as const;
