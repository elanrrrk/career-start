import { api } from "@/shared/api";

export const getRoadmaps = () => api.get("/roadmaps");

export const getRoadmapBySlug = (slug) =>
  api.get(`/roadmaps/${encodeURIComponent(slug)}`);

export const getSkillCases = (slug, skillId) =>
  api.get(
    `/roadmaps/${encodeURIComponent(slug)}/skills/${encodeURIComponent(skillId)}/cases`
  );