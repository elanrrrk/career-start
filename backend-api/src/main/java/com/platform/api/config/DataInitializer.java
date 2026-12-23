package com.platform.api.config;

import com.platform.api.entity.*;
import com.platform.api.repository.CaseRepository;
import com.platform.api.repository.UserRepository;
import org.springframework.boot.CommandLineRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Component
public class DataInitializer implements CommandLineRunner {

    private final UserRepository userRepository;
    private final CaseRepository caseRepository;
    private final PasswordEncoder passwordEncoder;

    public DataInitializer(UserRepository userRepository, CaseRepository caseRepository, PasswordEncoder passwordEncoder) {
        this.userRepository = userRepository;
        this.caseRepository = caseRepository;
        this.passwordEncoder = passwordEncoder;
    }

    @Override
    @Transactional
    public void run(String... args) {
        ensureUser("admin@platform.com", "admin123", Role.ADMIN, "Администратор", "Системы", "Главный администратор");
        User expert = ensureUser("expert@platform.com", "expert123", Role.EXPERT, "Мария", "Соколова", "Lead Product & Data Analyst");
        ensureUser("client@platform.com", "client123", Role.CLIENT, "Алексей", "Смирнов", "Начинающий аналитик");

        ensureEasyCase(expert);
        ensureMediumCase(expert);
        ensureHardCase(expert);
    }

    private User ensureUser(String email, String rawPassword, Role role, String firstName, String lastName, String headline) {
        User user = userRepository.findByEmail(email).orElseGet(() ->
                new User(email, passwordEncoder.encode(rawPassword), role, firstName, lastName, headline)
        );
        boolean changed = false;
        if (user.getFirstName() == null) {
            user.setFirstName(firstName);
            changed = true;
        }
        if (user.getLastName() == null) {
            user.setLastName(lastName);
            changed = true;
        }
        if (user.getHeadline() == null || user.getHeadline().isBlank()) {
            user.setHeadline(headline);
            changed = true;
        }
        if (user.getId() == null || changed) {
            user = userRepository.save(user);
        }
        return user;
    }

    private void ensureEasyCase(User expert) {
        String title = "SQL-аудит воронки активации мобильного приложения";
        if (caseRepository.existsByTitle(title)) return;

        Case c = new Case(
                title,
                "Продукт: сервис подписки на аудиокниги. После релиза нового экрана регистрации конверсия в первую прослушанную книгу снизилась на 14%. Изучите таблицу событий, посчитайте конверсию по шагам воронки и сформулируйте 3 проверяемые гипотезы.",
                "Продуктовый аналитик",
                List.of("SQL", "Воронка", "Активация"),
                120,
                expert
        );
        c.setDifficulty(CaseDifficulty.EASY);
        c.setAnswerFormat(AnswerFormat.STRUCTURED);
        c.setEstimatedTimeRange("до 2 часов");
        c.setRequiredSkills(List.of("SQL", "Python (базовая визуализация и анализ)", "Формулирование гипотез"));
        c.setRecommendedCompetencies(List.of("SQL", "Python (базовая визуализация и анализ)", "Формулирование гипотез"));
        c.setMaterials(List.of(
                new CaseMaterial("Датасет событий пользователей (CSV)", "DATASET", "https://storage.platform.local/datasets/activation_events.csv", "Логи регистрации и прослушиваний за 30 дней"),
                new CaseMaterial("Схема таблиц событий", "IMAGE", "https://storage.platform.local/images/erd_activation.png", "Описание полей user_id, event_name, event_ts")
        ));
        c.setCalculationInfo("Ожидаемая базовая конверсия до релиза: 42.5%, после релиза: 28.5% (-14 п.п.). Главный отвал происходит на шаге выбора жанров после регистрации.");
        c.setExpertCheckTimeMinutes(20);
        c.setExpectedFeedbackFormat("1) Проверить корректность SQL-запроса и цифр конверсии. 2) Оценить реалистичность 3 гипотез. 3) Указать, какие метрики не учтены.");
        c.setEvaluationCriteria(List.of(
                new EvaluationCriterion("Точность SQL-запросов и расчетов воронки", 40, "Верная группировка по уникальным user_id и порядок этапов"),
                new EvaluationCriterion("Визуализация и интерпретация узкого места", 30, "Четкое выделение шага с максимальной потерей"),
                new EvaluationCriterion("Качество сформулированных гипотез", 30, "Связь гипотез с данными и измеримый эффект")
        ));
        c.setPublished(true);
        caseRepository.save(c);
    }

    private void ensureMediumCase(User expert) {
        String title = "Дизайн и анализ A/B-теста нового онбординга";
        if (caseRepository.existsByTitle(title)) return;

        Case c = new Case(
                title,
                "Продукт: EdTech-платформа курсов. Команда хочет заменить длинную анкету интересов на интерактивный мини-тест. Спроектируйте дизайн A/B-эксперимента, рассчитайте необходимый размер выборки и проанализируйте результаты с проверкой статистической значимости.",
                "Продуктовый аналитик",
                List.of("A/B-тесты", "Статистика", "Онбординг"),
                240,
                expert
        );
        c.setDifficulty(CaseDifficulty.MEDIUM);
        c.setAnswerFormat(AnswerFormat.SEMI_OPEN);
        c.setEstimatedTimeRange("2-6 часов");
        c.setRequiredSkills(List.of("Продуктовое мышление", "Основы статистики", "Дизайн А/Б тестов"));
        c.setRecommendedCompetencies(List.of("Продуктовое мышление", "Основы статистики", "Дизайн А/Б тестов"));
        c.setMaterials(List.of(
                new CaseMaterial("Результаты A/B-эксперимента (CSV)", "DATASET", "https://storage.platform.local/datasets/ab_onboarding.csv", "Группы A и B, целевая и guardrail-метрики"),
                new CaseMaterial("Макеты старого и нового онбординга", "IMAGE", "https://storage.platform.local/images/onboarding_flow.png", "Сравнение экранов A и B")
        ));
        c.setCalculationInfo("MDE = 3%, alpha = 0.05, power = 0.8 -> размер выборки около 4800 пользователей на группу. В данных присутствует эффект новизны и перекос по мобильному трафику.");
        c.setExpertCheckTimeMinutes(35);
        c.setExpectedFeedbackFormat("Структура фидбека: сильные стороны дизайна, ошибки в расчете выборки или критериев (t-test / Mann-Whitney), решение по раскатке фичи.");
        c.setEvaluationCriteria(List.of(
                new EvaluationCriterion("Выбор ключевой и guardrail-метрик", 25, "Учет конверсии и отсутствия деградации retention"),
                new EvaluationCriterion("Дизайн эксперимента и расчет выборки", 35, "Корректные MDE, мощность, длительность и сплитование"),
                new EvaluationCriterion("Статистический вывод и бизнес-рекомендация", 40, "Проверка допущений и аргументированное решение о релизе")
        ));
        c.setPublished(true);
        caseRepository.save(c);
    }

    private void ensureHardCase(User expert) {
        String title = "ML-скоринг оттока и unit-экономика удержания в финтехе";
        if (caseRepository.existsByTitle(title)) return;

        Case c = new Case(
                title,
                "Продукт: цифровой банк для малого бизнеса. За последние 2 квартала вырос отток активных ИП. Постройте модель прогнозирования оттока, оцените доверительные интервалы uplift-эффекта от программы лояльности и предложите экономически обоснованный порог таргетирования.",
                "Финансовый аналитик",
                List.of("ML", "Churn", "Unit-экономика", "Causal Inference", "Uplift"),
                480,
                expert
        );
        c.setDifficulty(CaseDifficulty.HARD);
        c.setAnswerFormat(AnswerFormat.OPEN);
        c.setEstimatedTimeRange("> 6 часов");
        c.setRequiredSkills(List.of("Глубокое продуктовое мышление", "ML", "Causal Inference (CI)", "Доверительные интервалы", "Статистика сложная"));
        c.setRecommendedCompetencies(List.of("Глубокое продуктовое мышление", "ML", "Causal Inference (CI)", "Доверительные интервалы", "Статистика сложная"));
        c.setMaterials(List.of(
                new CaseMaterial("Транзакционная история клиентов (Parquet/CSV)", "DATASET", "https://storage.platform.local/datasets/fintech_churn.csv", "12 месяцев истории транзакций и тарифов"),
                new CaseMaterial("Финансовая модель стоимости удержания", "DOCUMENT", "https://storage.platform.local/docs/retention_unit_econ.pdf", "CAC, LTV и маржинальность по сегментам")
        ));
        c.setCalculationInfo("Оптимальный порог вероятности оттока с учетом стоимости бонуса (1500 руб.) и среднего LTV сегмента находится в диапазоне 0.58-0.65. Важно исключить утечку данных (data leakage) по дате закрытия счета.");
        c.setExpertCheckTimeMinutes(50);
        c.setExpectedFeedbackFormat("Развернутый экспертный разбор: проверка утечек признаков, качество валидации ML-модели, корректность доверительных интервалов (bootstrap/CI) и финансового ROI.");
        c.setEvaluationCriteria(List.of(
                new EvaluationCriterion("Предобработка данных и отсутствие data leakage", 25, "Грамотное разделение по времени и генерация признаков"),
                new EvaluationCriterion("Качество ML-модели и статистической оценки (CI)", 35, "Выбор метрик PR-AUC/ROC-AUC и оценка неопределенности"),
                new EvaluationCriterion("Финансовое обоснование и продуктовая стратегия", 40, "Расчет ROI кампании удержания и выбор порога отсечения")
        ));
        c.setPublished(true);
        caseRepository.save(c);
    }
}