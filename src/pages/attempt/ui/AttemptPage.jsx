import { useCallback, useEffect, useState } from "react";
import { Link, Navigate, useParams, useSearchParams } from "react-router";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  FileUp,
  History,
  Layers,
  LoaderCircle,
  MessageSquare,
  RefreshCw,
  Send,
  Star,
} from "lucide-react";
import { api } from "@/shared/api";
import { ROUTES } from "@/shared/config/routes";
import { useSessionStore } from "@/entities/session";
import s from "./AttemptPage.module.css";

const REVIEW_MODES = [
  { value: "AI_ONLY", label: "Только ИИ-разбор (мгновенно)" },
  { value: "EXPERT_ONLY", label: "Только проверка экспертом" },
  { value: "AI_AND_EXPERT", label: "ИИ + профильный эксперт" },
];

const FORMAT_LABELS = {
  STRUCTURED: "Структурированный (вычисления)",
  SEMI_OPEN: "Полуоткрытый (вычисления + решения)",
  OPEN: "Открытый (высокая неопределенность)",
};

function parseCriteriaScores(raw) {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function AttemptPage() {
  const { id } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const accessToken = useSessionStore((state) => state.accessToken);
  const isInitialized = useSessionStore((state) => state.isInitialized);

  const tabParam = searchParams.get("tab");
  const activeTab = tabParam === "chat" ? "chat" : tabParam === "stages" ? "stages" : "solution";

  const [attempt, setAttempt] = useState(null);
  const [caseInfo, setCaseInfo] = useState(null);
  const [ticket, setTicket] = useState(null);
  const [stages, setStages] = useState([]);

  const [answersText, setAnswersText] = useState("");
  const [fileUrls, setFileUrls] = useState([]);
  const [newFileLink, setNewFileLink] = useState("");
  const [reviewMode, setReviewMode] = useState("AI_AND_EXPERT");
  const [questionText, setQuestionText] = useState("");
  const [ratingScore, setRatingScore] = useState(5);
  const [ratingComment, setRatingComment] = useState("");
  const [ratedSuccess, setRatedSuccess] = useState(false);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const showNotice = (msg) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(""), 3200);
  };

  const loadData = useCallback(async () => {
    if (!accessToken || !id) return;
    setLoading(true);
    setError("");
    try {
      const attemptData = await api.get(`/attempts/${id}`);
      setAttempt(attemptData);
      setAnswersText(attemptData.answers === "{}" ? "" : attemptData.answers ?? "");
      setFileUrls(attemptData.fileUrls ?? []);

      const [cData, tData, stagesData] = await Promise.all([
        api.get(`/cases/${attemptData.caseId}`).catch(() => null),
        attemptData.ticketId
          ? api.get(`/attempts/${id}/ticket`).catch(() => null)
          : Promise.resolve(null),
        api.get(`/attempts/${id}/stages`).catch(() => []),
      ]);
      setCaseInfo(cData);
      setTicket(tData);
      setStages(Array.isArray(stagesData) ? stagesData : []);
    } catch (err) {
      setError(err.message || "Не удалось загрузить данные попытки");
    } finally {
      setLoading(false);
    }
  }, [accessToken, id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const setTab = (tab) => {
    if (tab === "solution") setSearchParams({});
    else setSearchParams({ tab });
  };

  const canEditSolution =
    attempt?.status === "OPENED" || attempt?.status === "SOLUTION_ATTACHED";

  const handleSaveDraft = async () => {
    setBusy(true);
    setError("");
    try {
      const updated = await api.put(`/attempts/${id}/answers`, {
        answers: answersText,
        fileUrls,
      });
      setAttempt(updated);
      showNotice("Черновик решения сохранен");
    } catch (err) {
      setError(err.message || "Ошибка сохранения черновика");
    } finally {
      setBusy(false);
    }
  };

  const handleUploadMeta = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const presigned = await api.post("/files/presigned-url", {
        fileName: file.name,
        mimeType: file.type || "application/octet-stream",
        fileSize: file.size || 1,
      });
      const nextFiles = [...fileUrls, presigned.fileKey];
      setFileUrls(nextFiles);
      const updated = await api.put(`/attempts/${id}/answers`, {
        answers: answersText,
        fileUrls: nextFiles,
      });
      setAttempt(updated);
      showNotice(`Файл ${file.name} прикреплен к попытке`);
    } catch (err) {
      setError(err.message || "Не удалось получить ссылку загрузки файла");
    } finally {
      setBusy(false);
      event.target.value = "";
    }
  };

  const handleAddLink = () => {
    const trimmed = newFileLink.trim();
    if (!trimmed) return;
    setFileUrls((prev) => [...prev, trimmed]);
    setNewFileLink("");
  };

  const handleSubmit = async () => {
    setBusy(true);
    setError("");
    try {
      await api.put(`/attempts/${id}/answers`, {
        answers: answersText,
        fileUrls,
      });
      const submitted = await api.post(
        `/attempts/${id}/submit`,
        { reviewMode },
        { headers: { "Idempotency-Key": crypto.randomUUID() } }
      );
      setAttempt(submitted);
      await loadData();
      showNotice("Решение отправлено на проверку");
    } catch (err) {
      setError(err.message || "Не удалось отправить решение");
    } finally {
      setBusy(false);
    }
  };

  const handleSendQuestion = async (e) => {
    e.preventDefault();
    if (!questionText.trim()) return;
    setBusy(true);
    setError("");
    try {
      const updatedTicket = await api.post(`/attempts/${id}/questions`, {
        message: questionText.trim(),
      });
      setTicket(updatedTicket);
      setQuestionText("");
      await loadData();
      showNotice("Вопрос отправлен эксперту");
    } catch (err) {
      setError(err.message || "Не удалось отправить сообщение");
    } finally {
      setBusy(false);
    }
  };

  const handleComplete = async () => {
    setBusy(true);
    setError("");
    try {
      const updated = await api.post(`/attempts/${id}/complete`);
      setAttempt(updated);
      await loadData();
      showNotice("Кейс переведен в статус COMPLETED");
    } catch (err) {
      setError(err.message || "Не удалось завершить кейс");
    } finally {
      setBusy(false);
    }
  };

  const handleRateExpert = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api.post(`/attempts/${id}/rate-expert`, {
        score: Number(ratingScore),
        comment: ratingComment.trim() || null,
      });
      setRatedSuccess(true);
      showNotice("Оценка эксперта сохранена");
    } catch (err) {
      setError(err.message || "Не удалось оценить эксперта");
    } finally {
      setBusy(false);
    }
  };

  const criteriaScores = parseCriteriaScores(ticket?.criteriaScoresJson);

  if (!isInitialized) {
    return (
      <div className={s.page}>
        <div className={s.loading}>
          <LoaderCircle size={18} className={s.spin} /> Загрузка сессии...
        </div>
      </div>
    );
  }

  if (!accessToken) return <Navigate to={ROUTES.login} replace />;

  return (
    <div className={s.page}>
      <div className={s.container}>
        <div className={s.topBar}>
          <Link to={ROUTES.profile} className={s.backLink}>
            <ArrowLeft size={15} /> В личный кабинет
          </Link>
          <button type="button" className={s.refreshBtn} onClick={loadData} disabled={busy || loading}>
            <RefreshCw size={14} /> Обновить статус
          </button>
        </div>

        {error && (
          <div className={s.error} role="alert">
            {error}
          </div>
        )}
        {notice && (
          <div className={s.notice} role="status">
            {notice}
          </div>
        )}

        {loading ? (
          <div className={s.loading}>
            <LoaderCircle size={18} className={s.spin} /> Загружаем кейс и попытку...
          </div>
        ) : !attempt ? (
          <div className={s.emptyChat}>
            Не удалось загрузить данные попытки.
          </div>
        ) : (
          <>
            <header className={s.caseHeader}>
              <div className={s.caseIntro}>
                <div className={s.badgeLine}>
                  <span className={s.category}>{caseInfo?.category || attempt.caseCategory}</span>
                  {caseInfo?.difficulty && (
                    <span className={`${s.diffBadge} ${s[`diff_${caseInfo.difficulty}`]}`}>
                      {caseInfo.difficulty}
                    </span>
                  )}
                </div>
                <h1>{caseInfo?.title || attempt.caseTitle}</h1>
                <p className={s.caseDesc}>{caseInfo?.description || "Описание кейса"}</p>

                <div className={s.specLine}>
                  <span>
                    <Clock size={13} /> Время: {caseInfo?.estimatedTimeRange || `${caseInfo?.timeLimitMinutes || 60} мин`}
                  </span>
                  {caseInfo?.answerFormat && (
                    <span>
                      <Layers size={13} /> Формат ответа: {FORMAT_LABELS[caseInfo.answerFormat] || caseInfo.answerFormat}
                    </span>
                  )}
                </div>

                {caseInfo?.requiredSkills?.length > 0 && (
                  <div className={s.skillsBlock}>
                    <span className={s.subTitle}>Необходимые навыки и инструменты:</span>
                    <div className={s.skillList}>
                      {caseInfo.requiredSkills.map((sk) => (
                        <span key={sk}>{sk}</span>
                      ))}
                    </div>
                  </div>
                )}

                {caseInfo?.materials?.length > 0 && (
                  <div className={s.materialsBlock}>
                    <span className={s.subTitle}>Материалы для работы:</span>
                    <div className={s.materialList}>
                      {caseInfo.materials.map((mat, idx) => (
                        <a
                          key={`${mat.title}-${idx}`}
                          href={mat.url}
                          target="_blank"
                          rel="noreferrer"
                          className={s.materialCard}
                        >
                          <FileText size={14} />
                          <div>
                            <b>{mat.title}</b>
                            <small>
                              {mat.type}
                              {mat.description ? ` - ${mat.description}` : ""}
                            </small>
                          </div>
                          <ExternalLink size={13} />
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className={s.metaBox}>
                <div>
                  <span>Статус</span>
                  <b>{attempt.status}</b>
                </div>
                <div>
                  <span>Балл</span>
                  <b>{attempt.score != null ? `${attempt.score}%` : "-"}</b>
                </div>
                <div>
                  <span>Режим</span>
                  <b>{attempt.reviewMode || "Не выбран"}</b>
                </div>
              </div>
            </header>

            <div className={s.tabs} role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "solution"}
                className={activeTab === "solution" ? s.tabActive : s.tab}
                onClick={() => setTab("solution")}
              >
                Решение и оценка
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "chat"}
                className={activeTab === "chat" ? s.tabActive : s.tab}
                onClick={() => setTab("chat")}
              >
                <MessageSquare size={14} /> Диалог с экспертом
                {ticket ? ` (${ticket.messages?.length ?? 0})` : ""}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "stages"}
                className={activeTab === "stages" ? s.tabActive : s.tab}
                onClick={() => setTab("stages")}
              >
                <History size={14} /> Этапы ({stages.length})
              </button>
            </div>

            {activeTab === "solution" ? (
              <div className={s.panel}>
                <label className={s.fieldLabel}>
                  Текст решения
                  <textarea
                    rows={8}
                    value={answersText}
                    onChange={(e) => setAnswersText(e.target.value)}
                    disabled={!canEditSolution || busy}
                    placeholder="Опишите расчеты, выводы, SQL/код или ссылку на репозиторий/ноутбук..."
                  />
                </label>

                <div className={s.filesBlock}>
                  <div className={s.filesHead}>
                    <span>Прикрепленные файлы и ссылки ({fileUrls.length})</span>
                    {canEditSolution && (
                      <label className={s.uploadBtn}>
                        <FileUp size={14} /> Загрузить файл (PDF/ZIP/PNG/TXT)
                        <input type="file" onChange={handleUploadMeta} disabled={busy} />
                      </label>
                    )}
                  </div>

                  {canEditSolution && (
                    <div className={s.linkAdder}>
                      <input
                        value={newFileLink}
                        onChange={(e) => setNewFileLink(e.target.value)}
                        placeholder="Или вставьте URL (например, https://github.com/...)"
                      />
                      <button type="button" onClick={handleAddLink}>
                        Добавить ссылку
                      </button>
                    </div>
                  )}

                  {fileUrls.length > 0 && (
                    <ul className={s.fileList}>
                      {fileUrls.map((url, idx) => (
                        <li key={`${url}-${idx}`}>
                          <span>{url}</span>
                          {canEditSolution && (
                            <button
                              type="button"
                              onClick={() => setFileUrls((prev) => prev.filter((_, i) => i !== idx))}
                            >
                              Удалить
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {canEditSolution && (
                  <div className={s.submitBar}>
                    <select
                      value={reviewMode}
                      onChange={(e) => setReviewMode(e.target.value)}
                      aria-label="Режим проверки"
                    >
                      {REVIEW_MODES.map((m) => (
                        <option key={m.value} value={m.value}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                    <button type="button" className={s.secondaryBtn} onClick={handleSaveDraft} disabled={busy}>
                      Сохранить черновик
                    </button>
                    <button type="button" className={s.primaryBtn} onClick={handleSubmit} disabled={busy}>
                      Отправить на проверку
                    </button>
                  </div>
                )}

                {attempt.aiFeedback && (
                  <div className={s.feedbackBox}>
                    <h3>ИИ-разбор</h3>
                    <p>{attempt.aiFeedback}</p>
                  </div>
                )}

                {attempt.feedback && (
                  <div className={s.feedbackBox}>
                    <h3>Разбор эксперта</h3>
                    <p>{attempt.feedback}</p>
                    {criteriaScores.length > 0 && (
                      <div className={s.criteriaResultList}>
                        {criteriaScores.map((cs, idx) => (
                          <div key={idx} className={s.criteriaResultRow}>
                            <span>{cs.title}</span>
                            <b>
                              {cs.points} / {cs.maxPoints}
                            </b>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {!canEditSolution && attempt.status !== "COMPLETED" && (
                  <div className={s.completeBar}>
                    <button type="button" className={s.completeBtn} onClick={handleComplete} disabled={busy}>
                      <CheckCircle2 size={16} /> Завершить работу по кейсу (COMPLETED)
                    </button>
                  </div>
                )}

                {attempt.status === "COMPLETED" && ticket?.assignedExpertId && !ratedSuccess && (
                  <form className={s.ratingBox} onSubmit={handleRateExpert}>
                    <h3>
                      <Star size={16} /> Оцените работу эксперта
                    </h3>
                    <div className={s.ratingRow}>
                      <select
                        value={ratingScore}
                        onChange={(e) => setRatingScore(e.target.value)}
                        aria-label="Оценка от 1 до 5"
                      >
                        {[5, 4, 3, 2, 1].map((n) => (
                          <option key={n} value={n}>
                            {n} звезд
                          </option>
                        ))}
                      </select>
                      <input
                        value={ratingComment}
                        onChange={(e) => setRatingComment(e.target.value)}
                        placeholder="Комментарий к проверке (необязательно)"
                      />
                      <button type="submit" className={s.primaryBtn} disabled={busy}>
                        Отправить оценку
                      </button>
                    </div>
                  </form>
                )}
              </div>
            ) : activeTab === "chat" ? (
              <div className={s.panel}>
                {!ticket ? (
                  <div className={s.emptyChat}>
                    Для этой попытки тикет с экспертом не создан (выбран режим только ИИ или решение еще не отправлено).
                  </div>
                ) : (
                  <>
                    <div className={s.ticketMeta}>
                      <span>Статус тикета: <b>{ticket.status}</b></span>
                      <span>Вопросов: {ticket.questionsCount} · Ответов: {ticket.answersCount}</span>
                    </div>

                    {ticket.expertFeedback && (
                      <div className={s.feedbackBox}>
                        <h3>Первичный разбор эксперта</h3>
                        <p>{ticket.expertFeedback}</p>
                      </div>
                    )}

                    <div className={s.chatList}>
                      {(ticket.messages ?? []).length === 0 ? (
                        <p className={s.emptyChat}>Сообщений пока нет. Вы можете задать вопрос эксперту ниже.</p>
                      ) : (
                        ticket.messages.map((msg) => (
                          <div
                            key={msg.id}
                            className={msg.senderRole === "CLIENT" ? s.msgClient : s.msgExpert}
                          >
                            <div className={s.msgHead}>
                              <b>{msg.senderRole === "CLIENT" ? "Вы" : "Эксперт"}</b>
                              <small>{new Date(msg.createdAt).toLocaleString("ru-RU")}</small>
                            </div>
                            <p>{msg.message}</p>
                          </div>
                        ))
                      )}
                    </div>

                    {ticket.status !== "COMPLETED" && (
                      <form className={s.chatForm} onSubmit={handleSendQuestion}>
                        <textarea
                          rows={3}
                          value={questionText}
                          onChange={(e) => setQuestionText(e.target.value)}
                          placeholder="Напишите вопрос или апелляцию эксперту..."
                        />
                        <button type="submit" className={s.primaryBtn} disabled={busy || !questionText.trim()}>
                          <Send size={14} /> Отправить вопрос
                        </button>
                      </form>
                    )}
                  </>
                )}
              </div>
            ) : (
              <div className={s.panel}>
                <h3>Хронология этапов (SCD Type 2)</h3>
                {stages.length === 0 ? (
                  <p className={s.emptyChat}>Записей переходов этапов пока нет.</p>
                ) : (
                  <div className={s.stagesList}>
                    {stages.map((st) => (
                      <div key={st.id} className={s.stageItem}>
                        <div>
                          <b>{st.stage}</b>
                          <small>
                            Эксперт: {st.expertId ? String(st.expertId).slice(0, 8) : "не назначен"}
                          </small>
                        </div>
                        <div className={s.stageDates}>
                          <span>С: {new Date(st.validFromDttm).toLocaleString("ru-RU")}</span>
                          <span>
                            По: {st.validToDttm ? new Date(st.validToDttm).toLocaleString("ru-RU") : "активен сейчас"}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}