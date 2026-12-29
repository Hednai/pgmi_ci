// ============================================
// vitest.config.ts
// Configuration des tests frontend (Vitest + Testing Library).
// Séparée de vite.config.ts : seul l'outillage de test est ajouté, la
// configuration de build n'est pas touchée.
// ============================================
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { fileURLToPath, URL } from "node:url";

export default defineConfig({
  plugins: [react()],
  resolve: {
    // Même alias @ que l'application, pour que les tests importent comme elle.
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    // jsdom fournit le DOM dont les tests de composant ont besoin.
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
  },
});