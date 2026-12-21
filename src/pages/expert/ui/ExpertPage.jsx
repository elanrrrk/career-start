import { useCallback, useEffect, useState } from "react";
import { Link, Navigate } from "react-router";
import {
  Award,
  Check,
  Clock,
  Download,
  ExternalLink,
  FileText,
  LoaderCircle,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  Star,
  Trash2,
  Upload,
  Wallet,
} from "lucide-react";
import { api } from "@/shared/api";
import { ROUTES } from "@/shared/config/routes";
import { useSessionStore } from "@/entities/session";
import s from "./ExpertPage.module.css";

const QUEUE_STATUSES = [
  "QUEUED",
  "IN_PROGRESS",
  "QUESTION_RECEIVED",
  "FOLLOW_UP_QUESTION_RECEIVED",
  "REVIEW_SENT",
  "ANSWER_SENT",
  "COMPLETED",
];

const EMPTY_MATERIAL = { title: "", type: "DATASET", url: "", description: "" };
const EMPTY_CRITERION = { title: "", maxPoints: 30, description: "" };

function formatStoredFileName(keyOrUrl) {
  if (!keyOrUrl) return "Файл";
  if (keyOrUrl.startsWith("http://") || keyOrUrl.startsWith("https://")) {
    return keyOrUrl;
  }
  const lastSegment = keyOrUrl.split("/").pop() || keyOrUrl;
  const match = lastSegment.match(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-(.+)$/i);
  return match ? match[1] : lastSegment;
}

function inferMaterialType(fileName) {
  const lower = (fileName || "").toLowerCase();
  if (lower.endsWith(".png") || lower.endsWith(".jpg") || lower.endsWith(".jpeg")) {
    return "IMAGE";
  }
  if (lower.endsWith(".csv") || lower.endsWith(".xlsx")) {
    return "DATASET";
  }
  return "DOCUMENT";
}

export function ExpertPage() {
  const user = useSessionStore((state) => state.user);
  const accessToken = useSessionStore((state) => state.accessToken);
  const isInitialized = useSessionStore((state) => state.isInitialized);

  const [tab, setTab] = useState("activeChats");
  const [queueStatus, setQueueStatus] = useState("QUEUED");
  const [stats, setStats] = useState(null);
  const [queueTickets, setQueueTickets] = useState([]);
  const [activeChats, setActiveChats] = useState([]);
  const [closedChats, setClosedChats] = useState([]);
  const [cases, setCases] = useState([]);

  const [selectedTicket, setSelectedTicket] = useState(null);
  const [selectedAttempt, setSelectedAttempt] = useState(null);
  const [selectedCaseDetail, setSelectedCaseDetail] = useState(null);
  const [criteriaPoints, setCriteriaPoints] = useState({});
  const [reviewScore, setReviewScore] = useState(85);
  const [reviewFeedback, setReviewFeedback] = useState("");
  const [replyMessage, setReplyMessage] = useState("");

  const [newCase, setNewCase] = useState({
    title: "",
    description: "",
    category: "Продуктовый аналитик",
    difficulty: "MEDIUM",
    answerFormat: "SEMI_OPEN",
    estimatedTimeRange: "2-6 часов",
    timeLimitMinutes: 240,
    tags: "SQL, Статистика, Продуктовое мышление",
    requiredSkills: "Продуктовое мышление, Основы статистики, Дизайн А/Б тестов",
    calculationInfo: "",
    expertCheckTimeMinutes: 30,
    expectedFeedbackFormat: "1) Вычисления и логика. 2) Замечания. 3) Итоговая рекомендация.",
  });
  const [materials, setMaterials] = useState([]);
  const [materialDraft, setMaterialDraft] = useState(EMPTY_MATERIAL);
  const [uploadingMaterial, setUploadingMaterial] = useState(false);
  const [criteriaList, setCriteriaList] = useState([
    { title: "Точность расчетов", maxPoints: 40, description: "Корректность формул и цифр" },
    { title: "Продуктовые выводы", maxPoints: 60, description: "Глубина аргументации" },
  ]);
  const [criterionDraft, setCriterionDraft] = useState(EMPTY_CRITERION);

  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const isStaff = user?.role === "EXPERT" || user?.role === "ADMIN";

  const showNotice = (msg) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(""), 3200);
  };

  const loadWorkspace = useCallback(async () => {
    if (!accessToken || !isStaff) return;
    setLoading(true);
    setError("");
    try {
      const [statsRes, queueRes, activeRes, closedRes, casesRes] = await Promise.all([
        api.get("/expert/stats"),
        api.get(`/expert/tickets?status=${queueStatus}&page=1&limit=30`),
        api.get("/expert/tickets/my?closed=false&page=1&limit=30"),
        api.get("/expert/tickets/my?closed=true&page=1&limit=30"),
        api.get("/cases?page=1&limit=50"),
      ]);
      setStats(statsRes);
      setQueueTickets(queueRes?.items ?? []);
      setActiveChats(activeRes?.items ?? []);
      setClosedChats(closedRes?.items ?? []);
      setCases(casesRes?.items ?? []);
    } catch (err) {
      setError(err.message || "Не удалось загрузить данные кабинета эксперта");
    } finally {
      setLoading(false);
    }
  }, [accessToken, isStaff, queueStatus]);

  useEffect(() => {
    if (!accessToken || !isStaff) return;
    let active = true;
    Promise.resolve().then(() => {
      if (active) loadWorkspace();
    });
    return () => {
      active = false;
    };
  }, [accessToken, isStaff, loadWorkspace]);

  const handleOpenStoredFile = async (keyOrUrl) => {
    if (!keyOrUrl) return;
    setError("");
    if (keyOrUrl.startsWith("http://") || keyOrUrl.startsWith("https://")) {
      window.open(keyOrUrl, "_blank", "noopener,noreferrer");
      return;
    }

    try {
      const res = await api.get(`/files/download-url?key=${encodeURIComponent(keyOrUrl)}`);
      if (res?.downloadUrl) {
        window.open(res.downloadUrl, "_blank", "noopener,noreferrer");
      }
    } catch (err) {
      setError(err.message || "Не удалось получить ссылку на скачивание файла");
    }
  };

  const openTicket = async (ticketId) => {
    setBusy(true);
    setError("");
    try {
      const [ticketData, attemptData] = await Promise.all([
        api.get(`/expert/tickets/${ticketId}`),
        api.get(`/expert/tickets/${ticketId}/attempt`),
      ]);
      setSelectedTicket(ticketData);
      setSelectedAttempt(attemptData);

      const caseData = await api.get(`/cases/${ticketData.caseId}`).catch(() => null);
      setSelectedCaseDetail(caseData);

      const initPoints = {};
      if (caseData?.evaluationCriteria?.length) {
        caseData.evaluationCriteria.forEach((cr, idx) => {
          initPoints[idx] = Math.round(cr.maxPoints * 0.8);
        });
        const total = Object.values(initPoints).reduce((acc, v) => acc + v, 0);
        setReviewScore(Math.min(100, total));
      } else {
        setReviewScore(85);
      }
      setCriteriaPoints(initPoints);
    } catch (err) {
      setError(err.message || "Не удалось загрузить заявку");
    } finally {
      setBusy(false);
    }
  };

  const handleCriterionPointChange = (idx, maxPoints, rawVal) => {
    const val = Math.max(0, Math.min(maxPoints, Number(rawVal) || 0));
    const next = { ...criteriaPoints, [idx]: val };
    setCriteriaPoints(next);
    const total = Object.values(next).reduce((acc, v) => acc + v, 0);
    setReviewScore(Math.min(100, total));
  };

  const handleClaim = async (ticketId) => {
    setBusy(true);
    setError("");
    try {
      await api.post(`/expert/tickets/${ticketId}/claim`);
      showNotice("Заявка взята в работу");
      await loadWorkspace();
      await openTicket(ticketId);
      setTab("activeChats");
    } catch (err) {
      setError(err.message || "Не удалось взять заявку");
    } finally {
      setBusy(false);
    }
  };

  const handleRelease = async (ticketId) => {
    setBusy(true);
    setError("");
    try {
      await api.post(`/expert/tickets/${ticketId}/release`);
      setSelectedTicket(null);
      setSelectedAttempt(null);
      setSelectedCaseDetail(null);
      showNotice("Заявка возвращена в очередь");
      await loadWorkspace();
    } catch (err) {
      setError(err.message || "Не удалось вернуть заявку");
    } finally {
      setBusy(false);
    }
  };

  const handleSendReview = async (e) => {
    e.preventDefault();
    if (!selectedTicket) return;
    setBusy(true);
    setError("");
    try {
      const criteriaPayload = (selectedCaseDetail?.evaluationCriteria ?? []).map((cr, idx) => ({
        title: cr.title,
        maxPoints: cr.maxPoints,
        points: criteriaPoints[idx] ?? 0,
      }));
      const updated = await api.post(`/expert/tickets/${selectedTicket.id}/review`, {
        score: Number(reviewScore),
        feedback: reviewFeedback.trim(),
        criteriaScoresJson: criteriaPayload.length > 0 ? JSON.stringify(criteriaPayload) : null,
      });
      setSelectedTicket(updated);
      setReviewFeedback("");
      showNotice("Разбор отправлен, вознаграждение начислено");
      await loadWorkspace();
    } catch (err) {
      setError(err.message || "Ошибка отправки разбора");
    } finally {
      setBusy(false);
    }
  };

  const handleReplyQuestion = async (e) => {
    e.preventDefault();
    if (!selectedTicket || !replyMessage.trim()) return;
    setBusy(true);
    setError("");
    try {
      const updated = await api.post(`/expert/tickets/${selectedTicket.id}/answers`, {
        message: replyMessage.trim(),
      });
      setSelectedTicket(updated);
      setReplyMessage("");
      showNotice("Ответ отправлен студенту");
      await loadWorkspace();
    } catch (err) {
      setError(err.message || "Ошибка отправки ответа");
    } finally {
      setBusy(false);
    }
  };

  const handleUploadMaterialFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setUploadingMaterial(true);
    setError("");
    try {
      const formData = new FormData();
      formData.append("file", file);
      const uploaded = await api.upload("/files/upload?scope=CASE_MATERIAL", formData);

      const newMat = {
        title: materialDraft.title.trim() || uploaded.originalName,
        type: inferMaterialType(uploaded.originalName),
        url: uploaded.storageKey,
        description: materialDraft.description.trim() || `${Math.max(1, Math.round(uploaded.sizeBytes / 1024))} КБ`,
      };
      setMaterials((prev) => [...prev, newMat]);
      setMaterialDraft(EMPTY_MATERIAL);
      showNotice(`Материал "${uploaded.originalName}" загружен в S3`);
    } catch (err) {
      setError(err.message || "Не удалось загрузить файл материала");
    } finally {
      setUploadingMaterial(false);
    }
  };

  const handleAddMaterial = () => {
    if (!materialDraft.title.trim() || !materialDraft.url.trim()) return;
    setMaterials((prev) => [...prev, { ...materialDraft }]);
    setMaterialDraft(EMPTY_MATERIAL);
  };

  const handleRemoveMaterial = (idx) => {
    setMaterials((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleAddCriterion = () => {
    if (!criterionDraft.title.trim()) return;
    setCriteriaList((prev) => [
      ...prev,
      { ...criterionDraft, maxPoints: Math.max(1, Number(criterionDraft.maxPoints) || 10) },
    ]);
    setCriterionDraft(EMPTY_CRITERION);
  };

  const handleCreateCase = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const splitComma = (str) =>
        str
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean);

      await api.post("/cases", {
        title: newCase.title.trim(),
        description: newCase.description.trim(),
        category: newCase.category.trim(),
        difficulty: newCase.difficulty,
        answerFormat: newCase.answerFormat,
        estimatedTimeRange: newCase.estimatedTimeRange.trim(),
        timeLimitMinutes: Number(newCase.timeLimitMinutes) || 120,
        tags: splitComma(newCase.tags),
        requiredSkills: splitComma(newCase.requiredSkills),
        recommendedCompetencies: splitComma(newCase.requiredSkills),
        materials,
        calculationInfo: newCase.calculationInfo.trim() || null,
        expertCheckTimeMinutes: Number(newCase.expertCheckTimeMinutes) || 30,
        expectedFeedbackFormat: newCase.expectedFeedbackFormat.trim() || null,
        evaluationCriteria: criteriaList,
      });
      setNewCase((prev) => ({ ...prev, title: "", description: "", calculationInfo: "" }));
      setMaterials([]);
      showNotice("Кейс создан (в черновиках)");
      await loadWorkspace();
    } catch (err) {
      setError(err.message || "Не удалось создать кейс");
    } finally {
      setBusy(false);
    }
  };

  const handlePublishCase = async (caseId) => {
    setBusy(true);
    setError("");
    try {
      await api.patch(`/cases/${caseId}/publish`);
      showNotice("Кейс опубликован в каталог");
      await loadWorkspace();
    } catch (err) {
      setError(err.message || "Не удалось опубликовать кейс");
    } finally {
      setBusy(false);
    }
  };

  if (!isInitialized) {
    return (
      <div className={s.page}>
        <div className={s.loading}>
          <LoaderCircle size={18} className={s.spin} /> Проверка сессии...
        </div>
      </div>
    );
  }

  if (!accessToken) return <Navigate to={ROUTES.login} replace />;
  if (!isStaff) {
    return (
      <div className={s.page}>
        <div className={s.container}>
          <div className={s.error}>Доступ разрешен только для ролей EXPERT и ADMIN.</div>
          <Link to={ROUTES.profile} className={s.backLink}>Вернуться в профиль</Link>
        </div>
      </div>
    );
  }

  const displayedTickets =
    tab === "queue" ? queueTickets : tab === "closedChats" ? closedChats : activeChats;

  return (
    <div className={s.page}>
      <div className={s.container}>
        <header className={s.header}>
          <div>
            <h1>Личный кабинет эксперта</h1>
            <p>Статистика проверок и дохода, открытые и закрытые чаты, очередь заданий и база кейсов.</p>
          </div>
          <div className={s.headerActions}>
            <button type="button" className={s.refreshBtn} onClick={loadWorkspace}>
              <RefreshCw size={14} /> Обновить
            </button>
            <Link to={ROUTES.profile} className={s.backLink}>Профиль</Link>
          </div>
        </header>

        <section className={s.kpiGrid}>
          <div className={s.kpiCard}>
            <span><Award size={14} /> Отработано</span>
            <strong>{stats?.completedReviewsCount ?? 0}</strong>
            <small>Активных чатов: {stats?.activeChatsCount ?? 0}</small>
          </div>
          <div className={s.kpiCard}>
            <span><Wallet size={14} /> Заработано</span>
            <strong>{stats?.totalEarnings ?? 0} RUB</strong>
            <small>Закрытых чатов: {stats?.closedChatsCount ?? 0}</small>
          </div>
          <div className={s.kpiCard}>
            <span><Star size={14} /> Рейтинг</span>
            <strong>{stats?.averageRating != null ? `${stats.averageRating} / 5` : "-"}</strong>
            <small>Оценок: {stats?.ratingsCount ?? 0}</small>
          </div>
          <div className={s.kpiCard}>
            <span><MessageSquare size={14} /> В очереди</span>
            <strong>{stats?.queuedTicketsCount ?? 0}</strong>
            <small>Доступно к проверке</small>
          </div>
        </section>

        {error && <div className={s.error}>{error}</div>}
        {notice && <div className={s.notice}><Check size={14} /> {notice}</div>}

        <div className={s.tabs}>
          <button type="button" className={tab === "activeChats" ? s.tabActive : s.tab} onClick={() => setTab("activeChats")}>
            Текущие чаты ({activeChats.length})
          </button>
          <button type="button" className={tab === "closedChats" ? s.tabActive : s.tab} onClick={() => setTab("closedChats")}>
            Закрытые чаты ({closedChats.length})
          </button>
          <button type="button" className={tab === "queue" ? s.tabActive : s.tab} onClick={() => setTab("queue")}>
            Задания в очереди ({queueTickets.length})
          </button>
          <button type="button" className={tab === "cases" ? s.tabActive : s.tab} onClick={() => setTab("cases")}>
            База кейсов ({cases.length})
          </button>
          <button type="button" className={tab === "ratings" ? s.tabActive : s.tab} onClick={() => setTab("ratings")}>
            Отзывы ({stats?.recentRatings?.length ?? 0})
          </button>
        </div>

        {tab === "ratings" ? (
          <section className={s.card}>
            <h2>Оценки и отзывы студентов</h2>
            {(stats?.recentRatings ?? []).length === 0 ? (
              <p className={s.empty}>Пока нет отзывов от студентов.</p>
            ) : (
              <div className={s.list}>
                {stats.recentRatings.map((r) => (
                  <div key={r.id} className={s.listItem}>
                    <div>
                      <b>{r.caseTitle} - {r.score} / 5 звезд</b>
                      <small>{r.comment || "Без комментария"} · {new Date(r.createdAt).toLocaleString("ru-RU")}</small>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        ) : tab === "cases" ? (
          <div className={s.casesLayout}>
            <form className={s.card} onSubmit={handleCreateCase}>
              <h2><Plus size={16} /> Пополнить базу кейсов</h2>
              <input
                required
                placeholder="Название кейса"
                value={newCase.title}
                onChange={(e) => setNewCase((v) => ({ ...v, title: e.target.value }))}
              />
              <textarea
                required
                rows={4}
                placeholder="Контекст: описание продукта и задачи"
                value={newCase.description}
                onChange={(e) => setNewCase((v) => ({ ...v, description: e.target.value }))}
              />
              <div className={s.row2}>
                <input
                  required
                  placeholder="Категория (направление)"
                  value={newCase.category}
                  onChange={(e) => setNewCase((v) => ({ ...v, category: e.target.value }))}
                />
                <select
                  value={newCase.difficulty}
                  onChange={(e) => setNewCase((v) => ({ ...v, difficulty: e.target.value }))}
                >
                  <option value="EASY">EASY (до 2 часов)</option>
                  <option value="MEDIUM">MEDIUM (2-6 часов)</option>
                  <option value="HARD">HARD (&gt; 6 часов)</option>
                </select>
              </div>
              <div className={s.row2}>
                <select
                  value={newCase.answerFormat}
                  onChange={(e) => setNewCase((v) => ({ ...v, answerFormat: e.target.value }))}
                >
                  <option value="STRUCTURED">STRUCTURED (вычисления)</option>
                  <option value="SEMI_OPEN">SEMI_OPEN (полуоткрытый)</option>
                  <option value="OPEN">OPEN (открытый)</option>
                </select>
                <input
                  placeholder="Диапазон времени (напр. 2-6 часов)"
                  value={newCase.estimatedTimeRange}
                  onChange={(e) => setNewCase((v) => ({ ...v, estimatedTimeRange: e.target.value }))}
                />
              </div>
              <div className={s.row2}>
                <input
                  type="number"
                  min={5}
                  placeholder="Лимит (мин)"
                  value={newCase.timeLimitMinutes}
                  onChange={(e) => setNewCase((v) => ({ ...v, timeLimitMinutes: e.target.value }))}
                />
                <input
                  type="number"
                  min={5}
                  placeholder="Время проверки экспертом (мин)"
                  value={newCase.expertCheckTimeMinutes}
                  onChange={(e) => setNewCase((v) => ({ ...v, expertCheckTimeMinutes: e.target.value }))}
                />
              </div>
              <input
                placeholder="Необходимые навыки через запятую"
                value={newCase.requiredSkills}
                onChange={(e) => setNewCase((v) => ({ ...v, requiredSkills: e.target.value }))}
              />
              <input
                placeholder="Теги через запятую"
                value={newCase.tags}
                onChange={(e) => setNewCase((v) => ({ ...v, tags: e.target.value }))}
              />
              <textarea
                rows={2}
                placeholder="Инфо о правильности подсчетов (видно только экспертам)"
                value={newCase.calculationInfo}
                onChange={(e) => setNewCase((v) => ({ ...v, calculationInfo: e.target.value }))}
              />
              <textarea
                rows={2}
                placeholder="Формат ожидаемого фидбека от эксперта"
                value={newCase.expectedFeedbackFormat}
                onChange={(e) => setNewCase((v) => ({ ...v, expectedFeedbackFormat: e.target.value }))}
              />

              <div className={s.subSection}>
                <b>Материалы кейса ({materials.length})</b>
                <div className={s.row2}>
                  <input
                    placeholder="Название материала (необяз. при файле)"
                    value={materialDraft.title}
                    onChange={(e) => setMaterialDraft((v) => ({ ...v, title: e.target.value }))}
                  />
                  <select
                    value={materialDraft.type}
                    onChange={(e) => setMaterialDraft((v) => ({ ...v, type: e.target.value }))}
                  >
                    <option value="DATASET">DATASET</option>
                    <option value="IMAGE">IMAGE</option>
                    <option value="DOCUMENT">DOCUMENT</option>
                    <option value="LINK">LINK</option>
                  </select>
                </div>
                <div className={s.row2}>
                  <input
                    placeholder="URL материала (или загрузите файл ниже)"
                    value={materialDraft.url}
                    onChange={(e) => setMaterialDraft((v) => ({ ...v, url: e.target.value }))}
                  />
                  <button type="button" className={s.smallBtn} onClick={handleAddMaterial}>
                    + По ссылке
                  </button>
                </div>
                <label className={s.uploadLabel}>
                  {uploadingMaterial ? <LoaderCircle size={13} className={s.spin} /> : <Upload size={13} />}
                  {uploadingMaterial ? "Загружаем в S3..." : "Загрузить файл материала (XLSX, CSV, PDF, PNG...)"}
                  <input
                    type="file"
                    disabled={uploadingMaterial || busy}
                    accept=".xlsx,.csv,.pdf,.png,.jpg,.jpeg,.docx,.pptx,.zip,.txt"
                    onChange={handleUploadMaterialFile}
                  />
                </label>
                {materials.map((m, i) => (
                  <div key={i} className={s.materialItemRow}>
                    <small>{m.type}: {m.title}</small>
                    <button type="button" className={s.iconRemoveBtn} onClick={() => handleRemoveMaterial(i)} aria-label="Удалить материал">
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}
              </div>

              <div className={s.subSection}>
                <b>Оценочный лист ({criteriaList.length} критериев)</b>
                <div className={s.row2}>
                  <input
                    placeholder="Название критерия"
                    value={criterionDraft.title}
                    onChange={(e) => setCriterionDraft((v) => ({ ...v, title: e.target.value }))}
                  />
                  <input
                    type="number"
                    min={1}
                    placeholder="Макс. балл"
                    value={criterionDraft.maxPoints}
                    onChange={(e) => setCriterionDraft((v) => ({ ...v, maxPoints: e.target.value }))}
                  />
                </div>
                <button type="button" className={s.smallBtn} onClick={handleAddCriterion}>
                  + Критерий
                </button>
                {criteriaList.map((c, i) => (
                  <small key={i}>{c.title} (до {c.maxPoints} б.)</small>
                ))}
              </div>

              <button type="submit" className={s.primaryBtn} disabled={busy || uploadingMaterial}>
                Создать кейс
              </button>
            </form>

            <div className={s.card}>
              <h2>Список кейсов в базе</h2>
              <div className={s.list}>
                {cases.map((c) => (
                  <div key={c.id} className={s.listItem}>
                    <div>
                      <b>{c.title}</b>
                      <small>
                        {c.category} · {c.difficulty} · {c.estimatedTimeRange || `${c.timeLimitMinutes} мин`} ·{" "}
                        {c.isPublished ? "Опубликован" : "Черновик"}
                      </small>
                    </div>
                    {!c.isPublished && (
                      <button type="button" className={s.smallBtn} onClick={() => handlePublishCase(c.id)} disabled={busy}>
                        Опубликовать
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className={s.splitLayout}>
            <section className={s.card}>
              {tab === "queue" && (
                <div className={s.statusBar}>
                  <span>Статус:</span>
                  <select value={queueStatus} onChange={(e) => setQueueStatus(e.target.value)}>
                    {QUEUE_STATUSES.map((st) => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                </div>
              )}

              {loading ? (
                <div className={s.loading}><LoaderCircle size={16} className={s.spin} /> Загрузка...</div>
              ) : displayedTickets.length === 0 ? (
                <p className={s.empty}>Заявок в этом разделе пока нет.</p>
              ) : (
                <div className={s.list}>
                  {displayedTickets.map((t) => (
                    <div key={t.id} className={s.listItem}>
                      <div>
                        <b>{t.caseTitle}</b>
                        <small>
                          Студент: {t.studentName || t.studentEmail || "-"} · {t.status} · Вопр: {t.questionsCount}
                        </small>
                      </div>
                      <button type="button" className={s.smallBtn} onClick={() => openTicket(t.id)}>
                        Открыть
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className={s.card}>
              {!selectedTicket ? (
                <p className={s.empty}>Выберите чат или заявку слева для проверки по структуре эксперта.</p>
              ) : (
                <div className={s.detail}>
                  <div className={s.detailTop}>
                    <div>
                      <h2>{selectedTicket.caseTitle}</h2>
                      <small>
                        Студент: <b>{selectedTicket.studentName || selectedTicket.studentEmail}</b> ·{" "}
                        Статус: <b>{selectedTicket.status}</b>
                        {selectedTicket.expertEarnings != null ? ` · Начислено: ${selectedTicket.expertEarnings} RUB` : ""}
                      </small>
                    </div>
                    <div className={s.detailActions}>
                      {selectedTicket.status === "QUEUED" && (
                        <button type="button" className={s.primaryBtn} onClick={() => handleClaim(selectedTicket.id)} disabled={busy}>
                          Взять в работу
                        </button>
                      )}
                      {selectedTicket.status === "IN_PROGRESS" && (
                        <button type="button" className={s.secondaryBtn} onClick={() => handleRelease(selectedTicket.id)} disabled={busy}>
                          Вернуть в очередь
                        </button>
                      )}
                    </div>
                  </div>

                  {selectedAttempt && (
                    <div className={s.attemptBox}>
                      <h3>1. Решение от пользователя</h3>
                      <p className={s.answerText}>{selectedAttempt.answers}</p>
                      {(selectedAttempt.fileUrls ?? []).length > 0 && (
                        <div className={s.matRow}>
                          {selectedAttempt.fileUrls.map((fileRef, idx) => (
                            <button
                              key={idx}
                              type="button"
                              className={s.matLink}
                              onClick={() => handleOpenStoredFile(fileRef)}
                            >
                              <Download size={12} /> {formatStoredFileName(fileRef)}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {selectedCaseDetail && (
                    <div className={s.expertGuideBox}>
                      <h3>2. Контекст, материалы и гайд для эксперта</h3>
                      <p className={s.guideText}>{selectedCaseDetail.description}</p>
                      <div className={s.guideMeta}>
                        <span>
                          <Clock size={12} /> Оценочное время проверки: {selectedCaseDetail.expertCheckTimeMinutes || 30} мин
                        </span>
                        {selectedCaseDetail.recommendedCompetencies?.length > 0 && (
                          <span>Компетенции: {selectedCaseDetail.recommendedCompetencies.join(", ")}</span>
                        )}
                      </div>
                      {selectedCaseDetail.materials?.length > 0 && (
                        <div className={s.matRow}>
                          {selectedCaseDetail.materials.map((m, idx) => (
                            <button
                              key={idx}
                              type="button"
                              className={s.matLink}
                              onClick={() => handleOpenStoredFile(m.url)}
                            >
                              <FileText size={12} /> {m.title} ({m.type}) <ExternalLink size={11} />
                            </button>
                          ))}
                        </div>
                      )}
                      {selectedCaseDetail.calculationInfo && (
                        <div className={s.calcBox}>
                          <b>Инфо о правильности подсчетов:</b>
                          <p>{selectedCaseDetail.calculationInfo}</p>
                        </div>
                      )}
                      {selectedCaseDetail.expectedFeedbackFormat && (
                        <div className={s.calcBox}>
                          <b>Ожидаемый формат фидбека:</b>
                          <p>{selectedCaseDetail.expectedFeedbackFormat}</p>
                        </div>
                      )}
                    </div>
                  )}

                  {selectedTicket.status === "IN_PROGRESS" && (
                    <form className={s.subForm} onSubmit={handleSendReview}>
                      <h3>3. Оценочный лист и отправка разбора</h3>
                      {selectedCaseDetail?.evaluationCriteria?.length > 0 && (
                        <div className={s.criteriaGrid}>
                          {selectedCaseDetail.evaluationCriteria.map((cr, idx) => (
                            <div key={idx} className={s.criterionRow}>
                              <div>
                                <b>{cr.title}</b>
                                {cr.description && <small>{cr.description}</small>}
                              </div>
                              <div className={s.criterionInput}>
                                <input
                                  type="number"
                                  min={0}
                                  max={cr.maxPoints}
                                  value={criteriaPoints[idx] ?? 0}
                                  onChange={(e) => handleCriterionPointChange(idx, cr.maxPoints, e.target.value)}
                                />
                                <span>/ {cr.maxPoints}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      <label className={s.scoreField}>
                        Итоговый балл (0-100):
                        <input
                          type="number"
                          min={0}
                          max={100}
                          required
                          value={reviewScore}
                          onChange={(e) => setReviewScore(e.target.value)}
                        />
                      </label>
                      <textarea
                        rows={4}
                        required
                        value={reviewFeedback}
                        onChange={(e) => setReviewFeedback(e.target.value)}
                        placeholder="Напишите разбор по формату фидбека..."
                      />
                      <button type="submit" className={s.primaryBtn} disabled={busy}>
                        Отправить разбор студенту
                      </button>
                    </form>
                  )}

                  <div className={s.chatBox}>
                    <h3>Диалог по тикету</h3>
                    {selectedTicket.expertFeedback && (
                      <div className={s.msgExpert}>
                        <b>Первичный разбор:</b> {selectedTicket.expertFeedback}
                      </div>
                    )}
                    {(selectedTicket.messages ?? []).map((m) => (
                      <div key={m.id} className={m.senderRole === "EXPERT" ? s.msgExpert : s.msgClient}>
                        <b>{m.senderRole}</b>: {m.message}
                      </div>
                    ))}
                  </div>

                  {(selectedTicket.status === "QUESTION_RECEIVED" ||
                    selectedTicket.status === "FOLLOW_UP_QUESTION_RECEIVED") && (
                    <form className={s.subForm} onSubmit={handleReplyQuestion}>
                      <textarea
                        rows={3}
                        required
                        value={replyMessage}
                        onChange={(e) => setReplyMessage(e.target.value)}
                        placeholder="Ответить на вопрос студента..."
                      />
                      <button type="submit" className={s.primaryBtn} disabled={busy}>
                        <Send size={14} /> Отправить ответ
                      </button>
                    </form>
                  )}
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}