import { describe, expect, it } from "vitest";
import { createSearchSchema, updateSearchSchema } from "./index";

const validSearch = {
  name: "Nike vintage",
  query: "nike vintage",
  filters: {
    category: "79",
    brands: [],
    sizes: [],
    conditions: [],
    colors: [],
    materials: [],
    currency: "EUR",
    providerSpecific: {}
  }
};

describe("validation d’une alerte Vinted", () => {
  it("exige un titre et un type de produit", () => {
    expect(createSearchSchema.safeParse({ ...validSearch, name: "" }).success).toBe(false);
    expect(createSearchSchema.safeParse({ ...validSearch, filters: { ...validSearch.filters, category: undefined } }).success).toBe(false);
  });

  it("accepte au maximum deux mots-clés séparés par un espace", () => {
    expect(createSearchSchema.safeParse(validSearch).success).toBe(true);
    expect(createSearchSchema.safeParse({ ...validSearch, query: "nike air max" }).success).toBe(false);
    expect(createSearchSchema.safeParse({ ...validSearch, query: "nike  vintage" }).success).toBe(false);
  });

  it("ne complète pas un PATCH ON/OFF avec les valeurs par défaut", () => {
    expect(updateSearchSchema.parse({ enabled: false })).toEqual({ enabled: false });
    expect(updateSearchSchema.parse({ enabled: true })).toEqual({ enabled: true });
  });
});
