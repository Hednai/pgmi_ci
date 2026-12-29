// ============================================
// atoms/Field.test.tsx
// Tests du champ de formulaire : l'erreur du serveur s'affiche sous le
// champ et remplace l'aide. C'est la mécanique généralisée au ticket 36.
// ============================================
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { InputField } from "./Field.js";

afterEach(cleanup);

describe("InputField", () => {
  it("affiche l'erreur sous le champ quand elle est fournie", () => {
    render(<InputField label="Numéro" erreur="Numéro invalide" />);

    expect(screen.getByText("Numéro invalide")).toBeTruthy();
  });

  it("marque le champ invalide pour l'accessibilité", () => {
    render(<InputField label="Numéro" erreur="Numéro invalide" />);

    expect(screen.getByLabelText("Numéro").getAttribute("aria-invalid")).toBe("true");
  });

  it("montre l'aide et aucune erreur quand il n'y a pas d'erreur", () => {
    render(<InputField label="Numéro" aide="Format international" />);

    expect(screen.getByText("Format international")).toBeTruthy();
  });

  it("efface l'aide au profit de l'erreur", () => {
    render(<InputField label="Numéro" aide="Format international" erreur="Numéro invalide" />);

    expect(screen.queryByText("Format international")).toBeNull();
    expect(screen.getByText("Numéro invalide")).toBeTruthy();
  });
});