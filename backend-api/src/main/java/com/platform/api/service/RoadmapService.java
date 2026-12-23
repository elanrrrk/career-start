package com.platform.api.service;

import com.platform.api.dto.RoadmapResponse;
import com.platform.api.dto.RoadmapResponse.RoadmapCaseDto;
import com.platform.api.dto.RoadmapResponse.RoadmapGroupDto;
import com.platform.api.dto.RoadmapResponse.RoadmapLevelDto;
import com.platform.api.dto.RoadmapResponse.RoadmapSkillDto;
import com.platform.api.dto.RoadmapResponse.RoadmapSkillLevelDto;
import com.platform.api.dto.RoadmapResponse.RoadmapSummaryDto;
import com.platform.api.entity.Case;
import com.platform.api.entity.CaseDifficulty;
import com.platform.api.repository.CaseRepository;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

@Service
public class RoadmapService {

    public static final String PRODUCT_ANALYST_SLUG = "product-analyst";

    private static final String[] DEPTH_LABELS = {
            "Не нужен",
            "Знать",
            "Применять",
            "Вести самостоятельно"
    };

    private static final List<RoadmapLevelDto> LEVELS = List.of(
            new RoadmapLevelDto(
                    "INTERN",
                    1,
                    "Стажер-аналитик",
                    "Вводные и легкие кейсы",
                    "1-2 ч",
                    CaseDifficulty.EASY,
                    "intern"
            ),
            new RoadmapLevelDto(
                    "JUNIOR",
                    2,
                    "Джун-аналитик",
                    "Базовые практические кейсы",
                    "2-4 ч",
                    CaseDifficulty.EASY,
                    "junior"
            ),
            new RoadmapLevelDto(
                    "MIDDLE",
                    3,
                    "Мидл-аналитик",
                    "Средние кейсы",
                    "4-8 ч",
                    CaseDifficulty.MEDIUM,
                    "middle"
            ),
            new RoadmapLevelDto(
                    "SENIOR",
                    4,
                    "Сеньор-аналитик",
                    "Сложные комплексные кейсы",
                    "8-16 ч",
                    CaseDifficulty.HARD,
                    "senior"
            )
    );

    private static final List<RoadmapGroupDto> GROUPS = List.of(
            new RoadmapGroupDto("data", "Данные"),
            new RoadmapGroupDto("analysis", "Аналитика и ML"),
            new RoadmapGroupDto("biz", "Бизнес"),
            new RoadmapGroupDto("comm", "Коммуникация")
    );

    private static final List<SkillDefinition> SKILLS = List.of(
            new SkillDefinition(
                    "sql",
                    "data",
                    "SQL и работа с данными",
                    "Достать нужные данные и убедиться, что им можно верить.",
                    List.of(
                            level("INTERN", 2, "SELECT, WHERE, ORDER BY, базовые GROUP BY и COUNT DISTINCT. Понимание схемы таблиц."),
                            level("JUNIOR", 2, "JOIN разных типов, CASE, поиск дублей и пропусков в логах событий."),
                            level("MIDDLE", 3, "CTE (общие табличные выражения), оконные функции, когорты, проверка раздувания строк после JOIN."),
                            level("SENIOR", 3, "Воспроизводимые витрины и метрики на уровне пользователя из сырых данных, оптимизация тяжелых запросов.")
                    ),
                    List.of("sql", "postgresql", "cte", "витрина"),
                    List.of("sql-аудит", "оконн", "когорт")
            ),
            new SkillDefinition(
                    "metrics",
                    "data",
                    "Метрики и воронки",
                    "Выбрать метрику и посчитать ее так, чтобы она отвечала на бизнес-вопрос.",
                    List.of(
                            level("INTERN", 1, "Отличать абсолютные числа от конверсий и базовых метрик активации."),
                            level("JUNIOR", 2, "Воронка по шагам, конверсия от предыдущего и от первого шага, retention (удержание) по когортам."),
                            level("MIDDLE", 3, "Иерархия метрик (дерево метрик), разрезы по каналам и платформам, разница общего и сегментного значения."),
                            level("SENIOR", 3, "Основная и guardrail-метрики (защитные метрики), ловушки определений: на пользователя, сессию или заказ.")
                    ),
                    List.of("metrics", "metric", "funnel", "retention", "activation", "churn", "метрика", "метрики", "воронка", "активация", "онбординг"),
                    List.of("воронк", "активац", "удержан", "конверс", "метрик", "retention", "онбординг")
            ),
            new SkillDefinition(
                    "hyp",
                    "analysis",
                    "Формулирование гипотез",
                    "Превратить наблюдение об изменении метрики в проверяемые предположения.",
                    List.of(
                            level("INTERN", 1, "Сформулировать, что именно стоит проверить дальше, на основе найденной аномалии."),
                            level("JUNIOR", 2, "Предложить 2-3 разнородные гипотезы и указать, какими данными проверить каждую."),
                            level("MIDDLE", 3, "Учитывать сдвиг аудитории и качество логирования, оценивать приоритет и ожидаемый эффект гипотез."),
                            level("SENIOR", 3, "Строить дерево гипотез с критерием опровержения и порядком проверки, отделять причину от совпадения.")
                    ),
                    List.of("hypothesis", "hypotheses", "гипотеза", "гипотезы"),
                    List.of("гипотез")
            ),
            new SkillDefinition(
                    "seg",
                    "analysis",
                    "Сегментация и поиск причин",
                    "Локализовать проблему и не перепутать смену состава аудитории с изменением поведения.",
                    List.of(
                            level("INTERN", 1, "Сравнить метрику между базовыми срезами (платформа, город, тип устройства) и найти аномалию."),
                            level("JUNIOR", 2, "Разложить падение на шаги воронки и ключевые сегменты без смешивания периодов."),
                            level("MIDDLE", 3, "Отделять сдвиг состава (парадокс Симпсона) от изменения поведения внутри сегментов, матрица канал x платформа x период."),
                            level("SENIOR", 3, "Оценка гетерогенного эффекта по сегментам с поправкой на множественные сравнения и поиск групп с обратным эффектом.")
                    ),
                    List.of("segmentation", "cohort", "сегментация", "когорты"),
                    List.of("сегмент", "когорт", "причин", "симпсон")
            ),
            new SkillDefinition(
                    "stats",
                    "analysis",
                    "Статистика",
                    "Отличить статистически значимый сигнал от шума и оценить неопределенность вывода.",
                    List.of(
                            level("INTERN", 0, ""),
                            level("JUNIOR", 1, "Понимать p-value (уровень значимости), доверительный интервал и разницу между случайным шумом и эффектом."),
                            level("MIDDLE", 2, "z-тест, t-тест, Mann-Whitney и доверительные интервалы для долей; отличать статзначимость от практической важности."),
                            level("SENIOR", 3, "Оценка средних с выбросами, bootstrap (бутстрап), винсоризация, chi-square, CUPED (метод снижения дисперсии) и мощность теста.")
                    ),
                    List.of("stats", "statistics", "bootstrap", "cuped", "t-test", "mann-whitney", "статистика", "доверительные интервалы"),
                    List.of("статистик", "значимост", "доверительн", "bootstrap", "cuped", "выборк", "p-value")
            ),
            new SkillDefinition(
                    "ab",
                    "analysis",
                    "Дизайн и анализ A/B-тестов",
                    "Проектировать эксперименты и проверять, можно ли доверять их результатам.",
                    List.of(
                            level("INTERN", 0, ""),
                            level("JUNIOR", 1, "Понимать базовую идею контрольной и тестовой групп и почему наблюдение не равно эксперименту."),
                            level("MIDDLE", 2, "Расчет выборки (MDE, alpha, power), длительности теста, выбор основной и защитных метрик, базовый анализ итогов."),
                            level("SENIOR", 3, "Диагностика SRM (перекоса сплитования), эффект новизны, сетевые эффекты, оценка ITT (по назначению) и план повторного теста.")
                    ),
                    List.of("ab", "a/b", "а/б", "srm", "mde", "онлайн-эксперимент"),
                    List.of("a/b", "а/б", "эксперимент", "сплит", "mde", "srm")
            ),
            new SkillDefinition(
                    "ci",
                    "analysis",
                    "Causal Inference (причинно-следственный вывод)",
                    "Оценивать реальный эффект решений в условиях, когда классический A/B-тест невозможен или искажен.",
                    List.of(
                            level("INTERN", 0, ""),
                            level("JUNIOR", 0, ""),
                            level("MIDDLE", 1, "Понимать проблему корреляции и причинности, конфаундеры (искажающие факторы) и ошибку самоотбора."),
                            level("SENIOR", 3, "Применять DiD (разность разностей), PSM (псевдорандомизацию), IV (инструментальные переменные) и uplift-моделирование для оценки эффекта.")
                    ),
                    List.of("ci", "causal inference", "uplift", "did", "psm", "propensity", "iv"),
                    List.of("causal", "причинно-следств", "uplift", "конфаундер", "самоотбор", "разность разностей", "propensity")
            ),
            new SkillDefinition(
                    "ml",
                    "analysis",
                    "Машинное обучение (ML)",
                    "Строить и валидировать прогнозные модели для продуктовых задач без утечек данных.",
                    List.of(
                            level("INTERN", 0, ""),
                            level("JUNIOR", 0, ""),
                            level("MIDDLE", 2, "Формулировать бизнес-задачу как задачу ML, базовые модели классификации/регрессии, train/val/test split и выбор метрик."),
                            level("SENIOR", 3, "Исключать data leakage (утечку данных), калибровать вероятности, выбирать порог отсечения по ROI и строить uplift/churn-скоринг.")
                    ),
                    List.of("ml", "machine learning", "churn", "scoring", "roc-auc", "pr-auc", "скоринг"),
                    List.of("machine learning", "ml-скоринг", "data leakage", "отток", "прогнозир")
            ),
            new SkillDefinition(
                    "unit",
                    "biz",
                    "Юнит-экономика",
                    "Считать, зарабатывает ли продукт на одном пользователе, заказе или подписке.",
                    List.of(
                            level("INTERN", 0, ""),
                            level("JUNIOR", 1, "Понимать базовые показатели CAC (стоимость привлечения), ARPU и LTV (пожизненная ценность клиента)."),
                            level("MIDDLE", 2, "Расчет вклада заказа в маржу, разбор общих и канальных значений, оценка окупаемости кампании."),
                            level("SENIOR", 3, "Моделирование точки безубыточности, маржинальности по сегментам и оптимального порога таргетирования по ROI.")
                    ),
                    List.of("unit", "ltv", "cac", "arpu", "arppu", "roi", "юнит-экономика", "unit-экономика"),
                    List.of("юнит-эконом", "unit-эконом", "маржинал", "безубыточн", "окупаемост", "удержани")
            ),
            new SkillDefinition(
                    "prio",
                    "biz",
                    "Приоритизация и рекомендации",
                    "Переводить цифры в конкретный план действий с оценкой эффекта и рисков.",
                    List.of(
                            level("INTERN", 1, "Сформулировать понятный следующий шаг для команды по итогам разбора."),
                            level("JUNIOR", 1, "Предложить 2-3 варианта действий с аргументацией, почему стоит начать с конкретного."),
                            level("MIDDLE", 2, "Приоритизация по ICE/RICE, оценка ожидаемого эффекта в числах и ограничений внедрения."),
                            level("SENIOR", 3, "Стратегическое решение (запускать, доработать или откатить), план раскатки, риски и критерии пересмотра.")
                    ),
                    List.of("rice", "ice", "продуктовое мышление", "глубокое продуктовое мышление", "приоритизация"),
                    List.of("продуктовое мышлен", "приорит", "рекомендац", "стратег", "раскат")
            ),
            new SkillDefinition(
                    "viz",
                    "comm",
                    "Визуализация данных",
                    "Показывать результаты так, чтобы ключевой вывод считывался за несколько секунд.",
                    List.of(
                            level("INTERN", 1, "Выбрать подходящий тип графика и подписать оси, единицы измерения и период."),
                            level("JUNIOR", 2, "Один график с выводом в заголовке и без визуального шума для воронки или динамики."),
                            level("MIDDLE", 3, "Наглядные графики для сегментов, когортных таблиц и распределений, понятные без устных пояснений."),
                            level("SENIOR", 3, "Система визуальных доказательств для стейкхолдеров (заинтересованных лиц): один слайд, одно сообщение.")
                    ),
                    List.of("viz", "visualization", "bi", "tableau", "power bi", "superset", "python (базовая визуализация и анализ)"),
                    List.of("визуализац", "дашборд", "график")
            ),
            new SkillDefinition(
                    "comm",
                    "comm",
                    "Презентация и коммуникация",
                    "Доносить выводы и ограничения до тех, кто принимает продуктовые и финансовые решения.",
                    List.of(
                            level("INTERN", 1, "Короткий вывод из 3-5 предложений: сначала главное, затем подтверждающие числа."),
                            level("JUNIOR", 2, "Структурированный отчет: задача, метод, ключевой результат, ограничения и следующий шаг."),
                            level("MIDDLE", 2, "Резюме на одну страницу для продакта: ответ в первом абзаце, явно названная неопределенность."),
                            level("SENIOR", 3, "Защита решения на 5-7 слайдов перед руководством с финансовым обоснованием, рисками и планом действий.")
                    ),
                    List.of("communication", "presentation", "storytelling", "коммуникация", "презентация"),
                    List.of("коммуникац", "презентац", "сторителлинг", "аргументированн")
            )
    );

    private static final Map<String, SkillDefinition> SKILL_BY_ID = SKILLS.stream()
            .collect(Collectors.toUnmodifiableMap(SkillDefinition::id, Function.identity()));

    private final CaseRepository caseRepository;

    public RoadmapService(CaseRepository caseRepository) {
        this.caseRepository = caseRepository;
    }

    public List<RoadmapSummaryDto> listRoadmaps() {
        return List.of(new RoadmapSummaryDto(
                PRODUCT_ANALYST_SLUG,
                "Роадмап продуктового аналитика",
                "Четыре стадии роста от стажера до сеньора и 12 ключевых навыков с переходом к практическим кейсам.",
                LEVELS.size(),
                SKILLS.size()
        ));
    }

    @Transactional(readOnly = true)
    public RoadmapResponse getRoadmap(String slug) {
        validateSlug(slug);
        List<Case> publishedCases = loadPublishedCasesSorted();

        List<RoadmapSkillDto> skillDtos = SKILLS.stream()
                .map(def -> toSkillDto(def, publishedCases))
                .toList();

        return new RoadmapResponse(
                PRODUCT_ANALYST_SLUG,
                "Роадмап продуктового аналитика",
                "Четыре стадии (Стажер, Джун, Мидл, Сеньор) и 12 навыков, включая Causal Inference и ML. Нажмите на навык, чтобы посмотреть требования по уровням и перейти к кейсам.",
                LEVELS,
                GROUPS,
                skillDtos
        );
    }

    @Transactional(readOnly = true)
    public List<RoadmapCaseDto> getCasesBySkill(String slug, String skillId) {
        validateSlug(slug);
        SkillDefinition def = resolveSkillOrThrow(skillId);
        List<Case> publishedCases = loadPublishedCasesSorted();

        List<RoadmapCaseDto> result = new ArrayList<>();
        for (Case c : publishedCases) {
            List<String> matched = findMatchedTerms(def, c);
            if (!matched.isEmpty()) {
                result.add(toCaseDto(c, matched));
            }
        }
        return result;
    }

    public Optional<SkillDefinition> findSkill(String rawSkill) {
        if (rawSkill == null || rawSkill.isBlank()) {
            return Optional.empty();
        }
        String normalized = rawSkill.trim().toLowerCase(Locale.ROOT);
        SkillDefinition direct = SKILL_BY_ID.get(normalized);
        if (direct != null) {
            return Optional.of(direct);
        }
        return SKILLS.stream()
                .filter(s -> s.name().toLowerCase(Locale.ROOT).equals(normalized))
                .findFirst();
    }

    public boolean matchesCase(SkillDefinition def, Case c) {
        return !findMatchedTerms(def, c).isEmpty();
    }

    public List<String> getSearchTokens(SkillDefinition def) {
        Set<String> tokens = new LinkedHashSet<>();
        tokens.add(def.name().toLowerCase(Locale.ROOT));
        for (String term : def.exactWordTerms()) {
            tokens.add(term.toLowerCase(Locale.ROOT));
        }
        for (String stem : def.containsTerms()) {
            tokens.add(stem.toLowerCase(Locale.ROOT));
        }
        return List.copyOf(tokens);
    }

    private void validateSlug(String slug) {
        if (!PRODUCT_ANALYST_SLUG.equalsIgnoreCase(slug)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Роадмап не найден: " + slug);
        }
    }

    private SkillDefinition resolveSkillOrThrow(String skillId) {
        return findSkill(skillId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Навык не найден: " + skillId));
    }

    private List<Case> loadPublishedCasesSorted() {
        Specification<Case> publishedSpec = (root, query, cb) -> cb.isTrue(root.get("isPublished"));
        List<Case> cases = new ArrayList<>(caseRepository.findAll(publishedSpec));
        cases.sort(Comparator
                .comparingInt((Case c) -> difficultyRank(c.getDifficulty()))
                .thenComparing(c -> c.getTitle() != null ? c.getTitle() : "", String.CASE_INSENSITIVE_ORDER));
        return cases;
    }

    private RoadmapSkillDto toSkillDto(SkillDefinition def, List<Case> publishedCases) {
        List<RoadmapCaseDto> matchedCases = new ArrayList<>();
        for (Case c : publishedCases) {
            List<String> matched = findMatchedTerms(def, c);
            if (!matched.isEmpty()) {
                matchedCases.add(toCaseDto(c, matched));
            }
        }

        List<RoadmapSkillLevelDto> levelDtos = def.levels().stream()
                .map(l -> new RoadmapSkillLevelDto(
                        l.levelId(),
                        l.depth(),
                        DEPTH_LABELS[Math.max(0, Math.min(l.depth(), 3))],
                        l.expectation()
                ))
                .toList();

        return new RoadmapSkillDto(
                def.id(),
                def.groupId(),
                def.name(),
                def.summary(),
                "/cases?skill=" + def.id(),
                matchedCases.size(),
                levelDtos,
                matchedCases
        );
    }

    private RoadmapCaseDto toCaseDto(Case c, List<String> matchedSkills) {
        return new RoadmapCaseDto(
                c.getId(),
                c.getTitle(),
                c.getCategory(),
                c.getDifficulty(),
                c.getAnswerFormat(),
                c.getEstimatedTimeRange(),
                c.getTimeLimitMinutes(),
                matchedSkills
        );
    }

    private List<String> findMatchedTerms(SkillDefinition def, Case c) {
        Set<String> candidateValues = new LinkedHashSet<>();
        if (c.getRequiredSkills() != null) {
            candidateValues.addAll(c.getRequiredSkills());
        }
        if (c.getTags() != null) {
            candidateValues.addAll(c.getTags());
        }
        if (c.getRecommendedCompetencies() != null) {
            candidateValues.addAll(c.getRecommendedCompetencies());
        }

        Set<String> matched = new LinkedHashSet<>();
        for (String rawValue : candidateValues) {
            if (rawValue == null || rawValue.isBlank()) {
                continue;
            }
            String lower = rawValue.toLowerCase(Locale.ROOT);
            if (matchesSkillText(def, lower)) {
                matched.add(rawValue);
            }
        }
        return new ArrayList<>(matched);
    }

    private boolean matchesSkillText(SkillDefinition def, String lowerText) {
        if (lowerText.equals(def.name().toLowerCase(Locale.ROOT))) {
            return true;
        }
        for (Pattern pattern : def.wordPatterns()) {
            if (pattern.matcher(lowerText).find()) {
                return true;
            }
        }
        for (String stem : def.containsTerms()) {
            if (lowerText.contains(stem)) {
                return true;
            }
        }
        return false;
    }

    private static int difficultyRank(CaseDifficulty difficulty) {
        if (difficulty == null) {
            return 99;
        }
        return switch (difficulty) {
            case EASY -> 1;
            case MEDIUM -> 2;
            case HARD -> 3;
        };
    }

    private static SkillLevelSpec level(String levelId, int depth, String expectation) {
        return new SkillLevelSpec(levelId, depth, expectation);
    }

    private static Pattern compileWordPattern(String term) {
        return Pattern.compile("(?iu)(?<![\\p{L}\\p{N}])" + Pattern.quote(term) + "(?![\\p{L}\\p{N}])");
    }

    public record SkillLevelSpec(String levelId, int depth, String expectation) {}

    public record SkillDefinition(
            String id,
            String groupId,
            String name,
            String summary,
            List<SkillLevelSpec> levels,
            List<String> exactWordTerms,
            List<String> containsTerms,
            List<Pattern> wordPatterns
    ) {
        public SkillDefinition(
                String id,
                String groupId,
                String name,
                String summary,
                List<SkillLevelSpec> levels,
                List<String> exactWordTerms,
                List<String> containsTerms
        ) {
            this(
                    id,
                    groupId,
                    name,
                    summary,
                    levels,
                    exactWordTerms.stream().map(s -> s.toLowerCase(Locale.ROOT)).toList(),
                    containsTerms.stream().map(s -> s.toLowerCase(Locale.ROOT)).toList(),
                    exactWordTerms.stream().map(RoadmapService::compileWordPattern).toList()
            );
        }
    }
}