"use client";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Build, SavedBuild } from "./build";
import type { BuildGuide } from "./build-guide";
import type { FilterSettings } from "./filter";
import type { AllocationMode, PassivePlan } from "./passive-plan";
type FilterDraft = {
  id: string;
  name: string;
  text: string;
  settings: FilterSettings;
  updatedAt: string;
  remoteId?: string;
};
type WorkspaceStore = {
  builds: SavedBuild[];
  guides: Record<string, BuildGuide>;
  guideChecklists: Record<string, Record<string, boolean>>;
  filters: FilterDraft[];
  allocations: string[];
  weaponSet1Allocations: string[];
  weaponSet2Allocations: string[];
  weaponSet: AllocationMode;
  showBothWeaponSets: boolean;
  ascendancy: string;
  classIndex: number;
  saveBuild: (build: Build, id?: string) => string;
  deleteBuild: (id: string) => void;
  setBuildTags: (id: string, tags: string[]) => void;
  saveGuide: (buildId: string, guide: BuildGuide) => void;
  toggleGuideChecklist: (guideId: string, itemId: string) => void;
  resetGuideChecklist: (guideId: string, itemIds?: string[]) => void;
  saveFilter: (draft: Omit<FilterDraft, "id" | "updatedAt">, id?: string) => string;
  deleteFilter: (id: string) => void;
  setAllocations: (ids: string[]) => void;
  setPassivePlan: (plan: PassivePlan) => void;
  setWeaponSet: (mode: AllocationMode) => void;
  setShowBothWeaponSets: (value: boolean) => void;
  setAscendancy: (id: string) => void;
  setClassIndex: (index: number) => void;
  clearDrafts: () => void;
};
export const useWorkspace = create<WorkspaceStore>()(
  persist(
    (set) => ({
      builds: [],
      guides: {},
      guideChecklists: {},
      filters: [],
      allocations: [],
      weaponSet1Allocations: [],
      weaponSet2Allocations: [],
      weaponSet: 0,
      showBothWeaponSets: false,
      ascendancy: "",
      classIndex: 6,
      saveBuild: (build, id) => {
        const key = id ?? crypto.randomUUID();
        set((state) => ({
          builds: [
            {
              id: key,
              build,
              updatedAt: new Date().toISOString(),
              tags: state.builds.find((b) => b.id === key)?.tags,
            },
            ...state.builds.filter((b) => b.id !== key),
          ],
        }));
        return key;
      },
      deleteBuild: (id) =>
        set((state) => {
          const nextGuides = { ...state.guides };
          delete nextGuides[id];
          return { builds: state.builds.filter((b) => b.id !== id), guides: nextGuides };
        }),
      saveGuide: (buildId, guide) =>
        set((state) => ({ guides: { ...state.guides, [buildId]: guide } })),
      toggleGuideChecklist: (guideId, itemId) =>
        set((state) => {
          const prev = state.guideChecklists[guideId] ?? {};
          return {
            guideChecklists: {
              ...state.guideChecklists,
              [guideId]: { ...prev, [itemId]: !prev[itemId] },
            },
          };
        }),
      resetGuideChecklist: (guideId, itemIds) =>
        set((state) => {
          const prev = { ...(state.guideChecklists[guideId] ?? {}) };
          if (itemIds?.length) {
            for (const id of itemIds) delete prev[id];
          } else {
            return {
              guideChecklists: { ...state.guideChecklists, [guideId]: {} },
            };
          }
          return {
            guideChecklists: { ...state.guideChecklists, [guideId]: prev },
          };
        }),
      setBuildTags: (id, tags) =>
        set((state) => ({
          builds: state.builds.map((b) =>
            b.id === id
              ? {
                  ...b,
                  tags: [...new Set(tags.map((tag) => tag.trim()).filter(Boolean))].slice(0, 20),
                  updatedAt: new Date().toISOString(),
                }
              : b,
          ),
        })),
      saveFilter: (draft, id) => {
        const key = id ?? crypto.randomUUID();
        set((state) => ({
          filters: [
            { ...draft, id: key, updatedAt: new Date().toISOString() },
            ...state.filters.filter((f) => f.id !== key),
          ],
        }));
        return key;
      },
      deleteFilter: (id) => set((state) => ({ filters: state.filters.filter((f) => f.id !== id) })),
      setAllocations: (allocations) => set({ allocations }),
      setPassivePlan: (plan) =>
        set({
          allocations: plan.shared,
          weaponSet1Allocations: plan.weapon1,
          weaponSet2Allocations: plan.weapon2,
        }),
      setWeaponSet: (weaponSet) => set({ weaponSet }),
      setShowBothWeaponSets: (showBothWeaponSets) => set({ showBothWeaponSets }),
      setAscendancy: (ascendancy) => set({ ascendancy }),
      setClassIndex: (classIndex) =>
        set({
          classIndex,
          allocations: [],
          weaponSet1Allocations: [],
          weaponSet2Allocations: [],
          ascendancy: "",
          weaponSet: 0,
        }),
      clearDrafts: () =>
        set({
          builds: [],
          guides: {},
          guideChecklists: {},
          filters: [],
          allocations: [],
          weaponSet1Allocations: [],
          weaponSet2Allocations: [],
          ascendancy: "",
          weaponSet: 0,
        }),
    }),
    { name: "exile-atlas-workspace-v1", skipHydration: true },
  ),
);
