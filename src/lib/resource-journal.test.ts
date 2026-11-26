import { describe, expect, it } from "vitest";
import { matchingResourceIds, journalRange, journalSince } from "./resource-journal";
import type { Resource, Unit } from "@/hooks/useResources";

const units: Unit[] = [
  { id: "u1", name: "Підрозділ 1", service: "ДСНС", region_id: "kyiv", region_name: "Київська", city: "Київ", lat: 0, lng: 0 },
  { id: "u2", name: "Підрозділ 2", service: "Поліція", region_id: "kyiv", region_name: "Київська", city: "Київ", lat: 0, lng: 0 },
  { id: "u3", name: "Підрозділ 3", service: "ДСНС", region_id: "lviv", region_name: "Львівська", city: "Львів", lat: 0, lng: 0 },
];
const resources: Resource[] = [
  { id: "r1", unit_id: "u1", type: "Автодрабина", label: "", quantity: 1, status: "maintenance", is_reserve: false },
  { id: "r2", unit_id: "u2", type: "Автодрабина", label: "", quantity: 1, status: "available", is_reserve: false },
  { id: "r3", unit_id: "u3", type: "Автодрабина", label: "", quantity: 1, status: "available", is_reserve: false },
  { id: "r4", unit_id: "u1", type: "Автоцистерна (АЦ)", label: "", quantity: 1, status: "available", is_reserve: false },
];
describe("journal selection", () => {
  it("combines region, service and resource type filters", () => {
    expect(matchingResourceIds(resources, units, "kyiv", "ДСНС", "Автодрабина")).toEqual(["r1"]);
  });
  it("keeps all resources when category filters are cleared", () => {
    expect(matchingResourceIds(resources, units, "all", "all", "all")).toEqual(["r1", "r2", "r3", "r4"]);
  });
  it("uses consecutive non-overlapping server pages", () => {
    expect(journalRange(1, 25)).toEqual({ from: 0, to: 24 });
    expect(journalRange(2, 25)).toEqual({ from: 25, to: 49 });
  });
  it("applies a seven-day window and no bound for all time", () => {
    expect(journalSince("week", Date.parse("2026-06-12T07:27:00Z"))).toBe("2026-06-05T07:27:00.000Z");
    expect(journalSince("all")).toBeNull();
  });
});