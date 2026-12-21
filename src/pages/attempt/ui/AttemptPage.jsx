import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import { Link, Navigate, useParams, useSearchParams } from "react-router";
import {
  ArrowLeft,
  Check,
  Clock,
  Database,
  Download,
  ExternalLink,
  FileText,
  History,
  Layers,
  LoaderCircle,
  MessageSquare,
  RefreshCw,
  Send,
  Star,
  Upload,
} from "lucide-react";
import { api } from "@/shared/api";
import { ROUTES } from "@/shared/config/routes";
import { useSessionStore } from "@/entities/session";
import s from "./AttemptPage.module.css";

const SqlSandbox = lazy(() =>
  import("./SqlSandbox").then((module) => ({ default: module.SqlSandbox }))
);

const STATUS_LABELS = {
  OPENED: "Открыт",
  SOLUTION_ATTACHED: "Черновик сохранен",
  PENDING_AI_REVIEW: "На проверке ИИ",
  AI_REVIEWED: "Проверено ИИ",
  PENDING_EXPERT_REVIEW: "Ожидает эксперта",
  EXPERT_REVIEW_RECEIVED: "Разбор получен",
  QUESTION_ASKED: "Задан вопрос",
  FOLLOW_UP_QUESTION_ASKED: "Доп. вопрос",
  EXPERT_ANSWER_RECEIVED: "Получен ответ эксперта",
  COMPLETED: "Завершен",
};

const FORMAT_LABELS = {
  STRUCTURED: "Структурированный",
  SEMI_OPEN: "Полуоткрытый",
  OPEN: "Открытый",
};

function formatStoredFileName(keyOrUrl) {
  if (!keyOrUrl) return "Файл";
  if (keyOrUrl.startsWith("http://") || keyOrUrl.startsWith("https://")) {
    return keyOrUrl;
  }
  const lastSegment = keyOrUrl.split("/").pop() || keyOrUrl;
  const match = lastSegment.match(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-(.+)$/i);
  return match ? match[1] : lastSegment;
}

export function AttemptPage() {
  const { id } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const accessToken = useSessionStore((state) => state.accessToken);
  const isInitialized = useSessionStore((state) => state.isInitialized);

  const initialTab = searchParams.get("tab") || "solution";
  const [activeTab, setActiveTab] = useState(initialTab);
  const [sandboxOpened, setSandboxOpened] = useState(initialTab === "sandbox");

  const [attempt, setAttempt] = useState(null);
  const [caseDetail, setCaseDetail] = useState(null);
  const [ticket, setTicket] = useState(null);
  const [stages, setStages] = useState([]);

  const [answersText, setAnswersText] = useState("");
  const [fileUrls, setFileUrls] = useState([]);
  const [externalLink, setExternalLink] = useState("");
  const [reviewMode, setReviewMode] = useState("AI_AND_EXPERT");

  const [questionText, setQuestionText] = useState("");
  const [ratingScore, setRatingScore] = useState(5);
  const [ratingComment, setRatingComment] = useState("");
  const [ratedSuccess, setRatedSuccess] = useState(false);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const showNotice = (msg) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(""), 3200);
  };

  const switchTab = (nextTab) => {
    if (nextTab === "sandbox") {
      setSandboxOpened(true);
    }
    setActiveTab(nextTab);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set("tab", nextTab);
      return next;
    }, { replace: true });
  };

  const loadAttemptWorkspace = useCallback(async () => {
    if (!accessToken || !id) return;
    setLoading(true);
    setError("");
    try {
      const attemptData = await api.get(`/attempts/${id}`);
      setAttempt(attemptData);
      setAnswersText(attemptData.answers && attemptData.answers !== "{}" ? attemptData.answers : "");
      setFileUrls(Array.isArray(attemptData.fileUrls) ? attemptData.fileUrls : []);
      if (attemptData.reviewMode) {
        setReviewMode(attemptData.reviewMode);
      }

      const [caseData, stagesData, ticketData] = await Promise.all([
        api.get(`/cases/${attemptData.caseId}`).catch(() => null),
        api.get(`/attempts/${id}/stages`).catch(() => []),
        attemptData.ticketId
          ? api.get(`/attempts/${id}/ticket`).catch(() => null)
          : Promise.resolve(null),
      ]);

      setCaseDetail(caseData);
      setStages(Array.isArray(stagesData) ? stagesData : []);
      setTicket(ticketData);
    } catch (err) {
      setError(err.message || "Не удалось загрузить рабочую область кейса");
    } finally {
      setLoading(false);
    }
  }, [accessToken, id]);

  useEffect(() => {
    if (!accessToken || !id) return;
    let active = true;
    Promise.resolve().then(() => {
      if (active) loadAttemptWorkspace();
    });
    return () => {
      active = false;
    };
  }, [accessToken, id, loadAttemptWorkspace]);

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !attempt) return;

    setUploading(true);
    setError("");
    try {
      const formData = new FormData();
      formData.append("file", file);
      const uploaded = await api.upload(`/files/upload?attemptId=${attempt.id}&scope=ATTEMPT`, formData);

      const nextFiles = Array.from(new Set([...fileUrls, uploaded.storageKey]));
      setFileUrls(nextFiles);

      const updated = await api.put(`/attempts/${attempt.id}/answers`, {
        answers: answersText,
        fileUrls: nextFiles,
      });
      setAttempt(updated);
      showNotice(`Файл "${uploaded.originalName}" загружен в S3 и сохранен в попытке`);
    } catch (err) {
      setError(err.message || "Не удалось загрузить файл");
    } finally {
      setUploading(false);
    }
  };

  const handleAddExternalLink = async () => {
    const trimmed = externalLink.trim();
    if (!trimmed) return;
    if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) {
      setError("Внешняя ссылка должна начинаться с http:// или https://");
      return;
    }
    setError("");
    const nextFiles = Array.from(new Set([...fileUrls, trimmed]));
    setFileUrls(nextFiles);
    setExternalLink("");

    if (attempt && isEditable) {
      try {
        const updated = await api.put(`/attempts/${attempt.id}/answers`, {
          answers: answersText,
          fileUrls: nextFiles,
        });
        setAttempt(updated);
        showNotice("Ссылка добавлена и сохранена");
      } catch (err) {
        setError(err.message || "Не удалось сохранить ссылку");
      }
    }
  };

  const handleRemoveFile = async (targetKey) => {
    const nextFiles = fileUrls.filter((item) => item !== targetKey);
    setFileUrls(nextFiles);
    if (attempt && isEditable) {
      try {
        const updated = await api.put(`/attempts/${attempt.id}/answers`, {
          answers: answersText,
          fileUrls: nextFiles,
        });
        setAttempt(updated);
      } catch (err) {
        setError(err.message || "Не удалось обновить список файлов");
      }
    }
  };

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

  const handleSaveDraft = async () => {
    if (!attempt) return;
    setBusy(true);
    setError("");
    try {
      const updated = await api.put(`/attempts/${attempt.id}/answers`, {
        answers: answersText,
        fileUrls,
      });
      setAttempt(updated);
      showNotice("Черновик решения сохранен");
    } catch (err) {
      setError(err.message || "Не удалось сохранить черновик");
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async () => {
    if (!attempt) return;
    setBusy(true);
    setError("");
    try {
      await api.put(`/attempts/${attempt.id}/answers`, {
        answers: answersText,
        fileUrls,
      });

      const idempotencyKey = typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `${attempt.id}-${Date.now()}`;

      const submitted = await api.post(
        `/attempts/${attempt.id}/submit`,
        { reviewMode },
        { headers: { "Idempotency-Key": idempotencyKey } }
      );
      setAttempt(submitted);
      showNotice("Решение отправлено на проверку");
      await loadAttemptWorkspace();
    } catch (err) {
      setError(err.message || "Не удалось отправить решение на проверку");
    } finally {
      setBusy(false);
    }
  };

  const handleComplete = async () => {
    if (!attempt) return;
    setBusy(true);
    setError("");
    try {
      const updated = await api.post(`/attempts/${attempt.id}/complete`);
      setAttempt(updated);
      showNotice("Кейс завершен");
      await loadAttemptWorkspace();
    } catch (err) {
      setError(err.message || "Не удалось завершить кейс");
    } finally {
      setBusy(false);
    }
  };

  const handleAskQuestion = async (e) => {
    e.preventDefault();
    if (!attempt || !questionText.trim()) return;
    setBusy(true);
    setError("");
    try {
      const updatedTicket = await api.post(`/attempts/${attempt.id}/questions`, {
        message: questionText.trim(),
      });
      setTicket(updatedTicket);
      setQuestionText("");
      showNotice("Вопрос отправлен эксперту");
      await loadAttemptWorkspace();
    } catch (err) {
      setError(err.message || "Не удалось отправить вопрос");
    } finally {
      setBusy(false);
    }
  };

  const handleRateExpert = async (e) => {
    e.preventDefault();
    if (!attempt) return;
    setBusy(true);
    setError("");
    try {
      await api.post(`/attempts/${attempt.id}/rate-expert`, {
        score: Number(ratingScore),
        comment: ratingComment.trim(),
      });
      setRatedSuccess(true);
      showNotice("Спасибо! Оценка эксперта сохранена");
    } catch (err) {
      setError(err.message || "Не удалось отправить оценку эксперта");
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

  if (!accessToken) {
    return <Navigate to={ROUTES.login} replace />;
  }

  const isEditable =
    attempt?.status === "OPENED" || attempt?.status === "SOLUTION_ATTACHED";

  const handleInsertFromSandbox = (snippet) => {
    if (!isEditable) {
      setError("Нельзя изменять текст ответа после отправки на проверку");
      return;
    }
    setAnswersText((prev) => (prev && prev.trim() ? `${prev.trimEnd()}\n\n${snippet}` : snippet));
    showNotice("Фрагмент из SQL-песочницы добавлен в ответ");
  };

  let parsedCriteria = [];
  if (ticket?.criteriaScoresJson) {
    try {
      const parsed = JSON.parse(ticket.criteriaScoresJson);
      if (Array.isArray(parsed)) {
        parsedCriteria = parsed;
      }
    } catch {
      parsedCriteria = [];
    }
  }

  return (
    <div className={s.page}>
      <div className={s.container}>
        <div className={s.topBar}>
          <Link to={ROUTES.cases} className={s.backLink}>
            <ArrowLeft size={14} /> К каталогу кейсов
          </Link>
          <button type="button" className={s.refreshBtn} onClick={loadAttemptWorkspace} disabled={loading}>
            <RefreshCw size={14} /> Обновить
          </button>
        </div>

        {error && (
          <div className={s.error} role="alert">
            {error}
          </div>
        )}
        {notice && (
          <div className={s.notice}>
            <Check size={14} /> {notice}
          </div>
        )}

        {loading && !attempt ? (
          <div className={s.loading}>
            <LoaderCircle size={18} className={s.spin} /> Загружаем попытку...
          </div>
        ) : !attempt ? (
          <div className={s.error}>Попытка не найдена.</div>
        ) : (
          <>
            <section className={s.caseHeader}>
              <div className={s.caseIntro}>
                <div className={s.badgeLine}>
                  <span className={s.category}>{attempt.caseCategory}</span>
                  {caseDetail?.difficulty && (
                    <span className={`${s.diffBadge} ${s[`diff_${caseDetail.difficulty}`]}`}>
                      {caseDetail.difficulty}
                    </span>
                  )}
                </div>
                <h1>{attempt.caseTitle}</h1>
                {caseDetail?.description && <p className={s.caseDesc}>{caseDetail.description}</p>}

                <div className={s.specLine}>
                  <span>
                    <Clock size={13} />{" "}
                    {caseDetail?.estimatedTimeRange || `${caseDetail?.timeLimitMinutes ?? 120} мин`}
                  </span>
                  {caseDetail?.answerFormat && (
                    <span>
                      <Layers size={13} /> {FORMAT_LABELS[caseDetail.answerFormat] || caseDetail.answerFormat}
                    </span>
                  )}
                </div>

                {(caseDetail?.requiredSkills?.length ?? 0) > 0 && (
                  <div className={s.skillsBlock}>
                    <span className={s.subTitle}>Необходимые навыки</span>
                    <div className={s.skillList}>
                      {caseDetail.requiredSkills.map((skill) => (
                        <span key={skill}>{skill}</span>
                      ))}
                    </div>
                  </div>
                )}

                {(caseDetail?.materials?.length ?? 0) > 0 && (
                  <div className={s.materialsBlock}>
                    <span className={s.subTitle}>Материалы и датасеты кейса</span>
                    <div className={s.materialList}>
                      {caseDetail.materials.map((mat, idx) => (
                        <button
                          key={idx}
                          type="button"
                          className={s.materialCard}
                          onClick={() => handleOpenStoredFile(mat.url)}
                        >
                          <FileText size={15} />
                          <div>
                            <b>{mat.title} ({mat.type})</b>
                            {mat.description && <small>{mat.description}</small>}
                          </div>
                          <ExternalLink size={12} />
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className={s.metaBox}>
                <div>
                  <span>Статус</span>
                  <b>{STATUS_LABELS[attempt.status] || attempt.status}</b>
                </div>
                <div>
                  <span>Дедлайн</span>
                  <b>{new Date(attempt.deadline).toLocaleDateString("ru-RU")}</b>
                </div>
                <div>
                  <span>Итоговый балл</span>
                  <b>{attempt.score != null ? `${attempt.score} / 100` : "-"}</b>
                </div>
              </div>
            </section>

            <div className={s.tabs}>
              <button
                type="button"
                className={activeTab === "solution" ? s.tabActive : s.tab}
                onClick={() => switchTab("solution")}
              >
                <FileText size={14} /> Решение и проверка
              </button>
              <button
                type="button"
                className={activeTab === "sandbox" ? s.tabActive : s.tab}
                onClick={() => switchTab("sandbox")}
              >
                <Database size={14} /> SQL-песочница
              </button>
              <button
                type="button"
                className={activeTab === "chat" ? s.tabActive : s.tab}
                onClick={() => switchTab("chat")}
              >
                <MessageSquare size={14} /> Чат с экспертом
                {ticket ? ` (${(ticket.messages ?? []).length})` : ""}
              </button>
              <button
                type="button"
                className={activeTab === "stages" ? s.tabActive : s.tab}
                onClick={() => switchTab("stages")}
              >
                <History size={14} /> Этапы ({stages.length})
              </button>
            </div>

            {activeTab === "solution" && (
              <section className={s.panel}>
                <label className={s.fieldLabel}>
                  <span>Текст решения, SQL-запросы, выводы и гипотезы</span>
                  <textarea
                    rows={10}
                    value={answersText}
                    disabled={!isEditable}
                    onChange={(e) => setAnswersText(e.target.value)}
                    placeholder="Опишите ход анализа, приведите расчеты, SQL-запросы и рекомендации..."
                  />
                </label>

                <div className={s.filesBlock}>
                  <div className={s.filesHead}>
                    <span>Прикрепленные файлы и ссылки ({fileUrls.length})</span>
                    {isEditable && (
                      <label className={s.uploadBtn}>
                        {uploading ? <LoaderCircle size={14} className={s.spin} /> : <Upload size={14} />}
                        {uploading ? "Загрузка в S3..." : "Загрузить файл (до 20 МБ)"}
                        <input
                          type="file"
                          disabled={uploading || busy}
                          accept=".pdf,.docx,.pptx,.zip,.png,.jpg,.jpeg,.txt,.csv,.xlsx"
                          onChange={handleFileUpload}
                        />
                      </label>
                    )}
                  </div>

                  {isEditable && (
                    <div className={s.linkAdder}>
                      <input
                        type="url"
                        value={externalLink}
                        onChange={(e) => setExternalLink(e.target.value)}
                        placeholder="Или добавьте внешнюю ссылку (https://...)"
                      />
                      <button type="button" onClick={handleAddExternalLink}>
                        Добавить ссылку
                      </button>
                    </div>
                  )}

                  {fileUrls.length > 0 && (
                    <ul className={s.fileList}>
                      {fileUrls.map((item) => (
                        <li key={item}>
                          <span>{formatStoredFileName(item)}</span>
                          <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
                            <button
                              type="button"
                              style={{ color: "#c4b5fd", display: "inline-flex", alignItems: "center", gap: "4px" }}
                              onClick={() => handleOpenStoredFile(item)}
                            >
                              <Download size={12} /> Скачать
                            </button>
                            {isEditable && (
                              <button type="button" onClick={() => handleRemoveFile(item)}>
                                Удалить
                              </button>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {isEditable ? (
                  <div className={s.submitBar}>
                    <select
                      value={reviewMode}
                      onChange={(e) => setReviewMode(e.target.value)}
                      aria-label="Режим проверки"
                    >
                      <option value="AI_ONLY">Быстрая проверка ИИ</option>
                      <option value="EXPERT_ONLY">Проверка профильным экспертом</option>
                      <option value="AI_AND_EXPERT">ИИ + профильный эксперт</option>
                    </select>

                    <button
                      type="button"
                      className={s.secondaryBtn}
                      onClick={handleSaveDraft}
                      disabled={busy || uploading}
                    >
                      Сохранить черновик
                    </button>

                    <button
                      type="button"
                      className={s.primaryBtn}
                      onClick={handleSubmit}
                      disabled={busy || uploading}
                    >
                      <Send size={14} /> Отправить на проверку
                    </button>
                  </div>
                ) : (
                  attempt.status !== "COMPLETED" && (
                    <div className={s.submitBar}>
                      <button
                        type="button"
                        className={s.completeBtn}
                        onClick={handleComplete}
                        disabled={busy}
                      >
                        <Check size={14} /> Завершить кейс
                      </button>
                    </div>
                  )
                )}

                {attempt.aiFeedback && (
                  <div className={s.feedbackBox}>
                    <h3>Заключение ИИ</h3>
                    <p>{attempt.aiFeedback}</p>
                  </div>
                )}

                {(attempt.feedback || ticket?.expertFeedback) && (
                  <div className={s.feedbackBox}>
                    <h3>Разбор эксперта</h3>
                    <p>{attempt.feedback || ticket?.expertFeedback}</p>

                    {parsedCriteria.length > 0 && (
                      <div className={s.criteriaResultList}>
                        {parsedCriteria.map((cr, idx) => (
                          <div key={idx} className={s.criteriaResultRow}>
                            <span>{cr.title}</span>
                            <b>{cr.points} / {cr.maxPoints}</b>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {attempt.status === "COMPLETED" && ticket?.assignedExpertId && !ratedSuccess && (
                  <form className={s.ratingBox} onSubmit={handleRateExpert}>
                    <h3><Star size={15} /> Оцените работу эксперта</h3>
                    <div className={s.ratingRow}>
                      <select
                        value={ratingScore}
                        onChange={(e) => setRatingScore(e.target.value)}
                        aria-label="Оценка эксперта"
                      >
                        <option value={5}>5 звезд</option>
                        <option value={4}>4 звезды</option>
                        <option value={3}>3 звезды</option>
                        <option value={2}>2 звезды</option>
                        <option value={1}>1 звезда</option>
                      </select>
                      <input
                        value={ratingComment}
                        onChange={(e) => setRatingComment(e.target.value)}
                        placeholder="Короткий отзыв о качестве разбора (необязательно)"
                      />
                      <button type="submit" className={s.primaryBtn} disabled={busy}>
                        Отправить оценку
                      </button>
                    </div>
                  </form>
                )}
              </section>
            )}

            {sandboxOpened && (
              <section
                className={s.panel}
                style={{ display: activeTab === "sandbox" ? "flex" : "none" }}
              >
                <Suspense
                  fallback={
                    <div className={s.loading}>
                      <LoaderCircle size={18} className={s.spin} /> Загружаем SQL-песочницу...
                    </div>
                  }
                >
                  <SqlSandbox
                    caseMaterials={caseDetail?.materials ?? []}
                    canInsertToAnswer={isEditable}
                    onInsertText={handleInsertFromSandbox}
                  />
                </Suspense>
              </section>
            )}

            {activeTab === "chat" && (
              <section className={s.panel}>
                {!ticket ? (
                  <p className={s.emptyChat}>
                    Тикет проверки появится после отправки решения в режиме с экспертом.
                  </p>
                ) : (
                  <>
                    <div className={s.ticketMeta}>
                      <span>Статус тикета: <b>{ticket.status}</b></span>
                      <span>Вопросов: {ticket.questionsCount} · Ответов: {ticket.answersCount}</span>
                    </div>

                    <div className={s.chatList}>
                      {ticket.expertFeedback && (
                        <div className={s.msgExpert}>
                          <div className={s.msgHead}>
                            <b>Эксперт (первичный разбор)</b>
                          </div>
                          <p>{ticket.expertFeedback}</p>
                        </div>
                      )}

                      {(ticket.messages ?? []).map((m) => (
                        <div key={m.id} className={m.senderRole === "EXPERT" ? s.msgExpert : s.msgClient}>
                          <div className={s.msgHead}>
                            <b>{m.senderRole === "EXPERT" ? "Эксперт" : "Вы"}</b>
                            <span>{new Date(m.createdAt).toLocaleString("ru-RU")}</span>
                          </div>
                          <p>{m.message}</p>
                        </div>
                      ))}
                    </div>

                    {ticket.status !== "COMPLETED" && (
                      <form className={s.chatForm} onSubmit={handleAskQuestion}>
                        <textarea
                          rows={3}
                          required
                          value={questionText}
                          onChange={(e) => setQuestionText(e.target.value)}
                          placeholder="Задайте уточняющий вопрос или апелляцию эксперту..."
                        />
                        <button type="submit" className={s.primaryBtn} disabled={busy}>
                          <Send size={14} /> Задать вопрос
                        </button>
                      </form>
                    )}
                  </>
                )}
              </section>
            )}

            {activeTab === "stages" && (
              <section className={s.panel}>
                {stages.length === 0 ? (
                  <p className={s.emptyChat}>История переходов пока пуста.</p>
                ) : (
                  <div className={s.stagesList}>
                    {stages.map((st) => (
                      <div key={st.id} className={s.stageItem}>
                        <div>
                          <b>{STATUS_LABELS[st.stage] || st.stage}</b>
                          <small>{st.expertId ? `expert_id: ${String(st.expertId).slice(0, 8)}` : "Без эксперта"}</small>
                        </div>
                        <div className={s.stageDates}>
                          <span>с {new Date(st.validFromDttm).toLocaleString("ru-RU")}</span>
                          <span>
                            по {st.validToDttm ? new Date(st.validToDttm).toLocaleString("ru-RU") : "текущий момент"}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}