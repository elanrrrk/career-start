package com.platform.api.controller;

import com.platform.api.dto.RoadmapResponse;
import com.platform.api.dto.RoadmapResponse.RoadmapCaseDto;
import com.platform.api.dto.RoadmapResponse.RoadmapSummaryDto;
import com.platform.api.service.RoadmapService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@Tag(name = "Roadmaps", description = "Карьерные роадмапы навыков и привязанные к ним кейсы")
@RestController
@RequestMapping("/api/v1/roadmaps")
public class RoadmapController {

    private final RoadmapService roadmapService;

    public RoadmapController(RoadmapService roadmapService) {
        this.roadmapService = roadmapService;
    }

    @Operation(summary = "Получить список доступных роадмапов")
    @GetMapping
    public ResponseEntity<List<RoadmapSummaryDto>> getRoadmaps() {
        return ResponseEntity.ok(roadmapService.listRoadmaps());
    }

    @Operation(summary = "Получить полный роадмап с уровнями, 12 навыками и кейсами")
    @GetMapping("/{slug}")
    public ResponseEntity<RoadmapResponse> getRoadmap(@PathVariable String slug) {
        return ResponseEntity.ok(roadmapService.getRoadmap(slug));
    }

    @Operation(summary = "Получить опубликованные кейсы по конкретному навыку роадмапа")
    @GetMapping("/{slug}/skills/{skillId}/cases")
    public ResponseEntity<List<RoadmapCaseDto>> getSkillCases(
            @PathVariable String slug,
            @PathVariable String skillId
    ) {
        return ResponseEntity.ok(roadmapService.getCasesBySkill(slug, skillId));
    }
}