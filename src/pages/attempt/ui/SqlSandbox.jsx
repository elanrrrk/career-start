import { useCallback, useEffect, useRef, useState } from "react";
import * as duckdb from "@duckdb/duckdb-wasm";
import duckdbWasmMvp from "@duckdb/duckdb-wasm/dist/duckdb-mvp.wasm?url";
import mvpWorkerUrl from "@duckdb/duckdb-wasm/dist/duckdb-browser-mvp.worker.js?url";
import duckdbWasmEh from "@duckdb/duckdb-wasm/dist/duckdb-eh.wasm?url";
import ehWorkerUrl from "@duckdb/duckdb-wasm/dist/duckdb-browser-eh.worker.js?url";
import * as XLSX from "xlsx";
import {
  AlertCircle,
  ClipboardCopy,
  Database,
  Download,
  LoaderCircle,
  Play,
  Table2,
  Upload,
} from "lucide-react";
import { api } from "@/shared/api";
import s from "./SqlSandbox.module.css";

const MAX_DISPLAY_ROWS = 500;
const MAX_INSERT_ROWS = 20;

const MANUAL_BUNDLES = {
  mvp: {
    mainModule: duckdbWasmMvp,
    mainWorker: mvpWorkerUrl,
  },
  eh: {
    mainModule: duckdbWasmEh,
    mainWorker: ehWorkerUrl,
  },
};

function extractFileName(pathOrUrl) {
  if (!pathOrUrl) return "dataset";
  const clean = pathOrUrl.split("?")[0];
  const last = clean.split("/").pop() || "dataset";
  const uuidMatch = last.match(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-(.+)$/i);
  return uuidMatch ? uuidMatch[1] : last;
}

function makeSafeTableName(rawName, existingNames = new Set()) {
  const withoutExt = String(rawName || "table").replace(/\.[^.]+$/, "");
  let normalized = withoutExt
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");

  if (!normalized || /^[0-9]/.test(normalized)) {
    normalized = `t_${normalized || "data"}`;
  }

  let candidate = normalized;
  let counter = 2;
  while (existingNames.has(candidate)) {
    candidate = `${normalized}_${counter}`;
    counter += 1;
  }
  return candidate;
}

function makeSafeColumnNames(rawHeaderRow, columnCount) {
  const used = new Set();
  const result = [];
  for (let i = 0; i < columnCount; i += 1) {
    const raw = rawHeaderRow && rawHeaderRow[i] != null ? String(rawHeaderRow[i]).trim() : "";
    let name = raw
      .replace(/["'`]/g, "")
      .replace(/\s+/g, "_")
      .replace(/[^a-zA-Z0-9а-яА-ЯёЁ_]/g, "_")
      .replace(/_+/g, "_")
      .replace(/^_+|_+$/g, "");
    if (!name) {
      name = `col_${i + 1}`;
    }
    let unique = name;
    let suffix = 2;
    while (used.has(unique.toLowerCase())) {
      unique = `${name}_${suffix}`;
      suffix += 1;
    }
    used.add(unique.toLowerCase());
    result.push(unique);
  }
  return result;
}

function decodeCsvBuffer(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  if (bytes.length === 0) {
    return "";
  }

  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder("utf-16le").decode(bytes.subarray(2));
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder("utf-16be").decode(bytes.subarray(2));
  }

  const utf8Bytes =
    bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf
      ? bytes.subarray(3)
      : bytes;

  const sampleLen = Math.min(utf8Bytes.length, 4096);
  for (let i = 0; i < sampleLen; i += 1) {
    if (utf8Bytes[i] === 0) {
      throw new Error(
        "Файл содержит бинарные данные и не является текстовым CSV. Если это таблица Excel, сохраните ее в формате .xlsx."
      );
    }
  }

  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(utf8Bytes);
  } catch {
    return new TextDecoder("windows-1251").decode(utf8Bytes);
  }
}

function detectCsvDelimiter(lines) {
  const candidates = [",", ";", "\t", "|"];
  const sample = lines.slice(0, 10);
  let bestDelim = ",";
  let bestScore = 0;

  for (const delim of candidates) {
    const counts = sample.map((line) => line.split(delim).length - 1);
    const total = counts.reduce((a, b) => a + b, 0);
    if (total > bestScore) {
      bestScore = total;
      bestDelim = delim;
    }
  }
  return bestDelim;
}

function sqlDelimLiteral(delim) {
  if (delim === "\t") return "E'\\t'";
  if (delim === "'") return "''''";
  return `'${delim}'`;
}

async function loadCsvTextIntoDuckDb(db, conn, tableName, rawCsvText) {
  const normalizedText = String(rawCsvText || "")
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n");
  const nonEmptyLines = normalizedText.split("\n").filter((line) => line.trim().length > 0);

  if (nonEmptyLines.length === 0) {
    throw new Error("Файл или лист таблицы не содержит данных");
  }

  const virtualName = `${tableName}_${Date.now()}.csv`;
  await db.registerFileText(virtualName, normalizedText);

  const detectedDelim = detectCsvDelimiter(nonEmptyLines);
  const delimSql = sqlDelimLiteral(detectedDelim);
  const hasMultipleLines = nonEmptyLines.length > 1;

  const queries = hasMultipleLines
    ? [
        `CREATE OR REPLACE TABLE "${tableName}" AS SELECT * FROM read_csv_auto('${virtualName}', header=true);`,
        `CREATE OR REPLACE TABLE "${tableName}" AS SELECT * FROM read_csv_auto('${virtualName}', header=true, all_varchar=true, null_padding=true, strict_mode=false);`,
        `CREATE OR REPLACE TABLE "${tableName}" AS SELECT * FROM read_csv_auto('${virtualName}', delim=${delimSql}, header=true, all_varchar=true, null_padding=true, strict_mode=false, ignore_errors=true);`,
        `CREATE OR REPLACE TABLE "${tableName}" AS SELECT * FROM read_csv_auto('${virtualName}', delim=${delimSql}, header=false, all_varchar=true, null_padding=true, strict_mode=false, ignore_errors=true);`,
      ]
    : [
        `CREATE OR REPLACE TABLE "${tableName}" AS SELECT * FROM read_csv_auto('${virtualName}', delim=${delimSql}, header=false, all_varchar=true, null_padding=true, strict_mode=false);`,
      ];

  for (const sql of queries) {
    try {
      await conn.query(sql);
      return;
    } catch {
      // Переходим к следующей стратегии разбора CSV
    }
  }

  // Гарантированный резервный разбор без CSV sniffer (для однострочных и нестандартных файлов)
  const wb = XLSX.read(normalizedText, { type: "string", FS: detectedDelim });
  const firstSheetName = wb.SheetNames?.[0];
  const sheet = firstSheetName ? wb.Sheets[firstSheetName] : null;
  const matrix = sheet ? XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" }) : [];

  const rows = matrix.length > 0 ? matrix : nonEmptyLines.map((line) => line.split(detectedDelim));
  const maxCols = Math.max(1, ...rows.map((row) => (Array.isArray(row) ? row.length : 1)));

  const useFirstRowAsHeader = rows.length > 1;
  const colNames = useFirstRowAsHeader
    ? makeSafeColumnNames(rows[0], maxCols)
    : makeSafeColumnNames(null, maxCols);
  const dataRows = (useFirstRowAsHeader ? rows.slice(1) : rows).map((row) => {
    const arr = Array.isArray(row) ? row : [row];
    return Array.from({ length: maxCols }, (_, idx) => (arr[idx] != null ? String(arr[idx]) : ""));
  });

  const cleanSheet = XLSX.utils.aoa_to_sheet(dataRows);
  const cleanCsv = XLSX.utils.sheet_to_csv(cleanSheet, { FS: ",", RS: "\n" });
  const normVirtualName = `${tableName}_norm_${Date.now()}.csv`;
  await db.registerFileText(normVirtualName, cleanCsv);

  const columnsSpec = colNames
    .map((col) => `'${col.replace(/'/g, "''")}': 'VARCHAR'`)
    .join(", ");

  await conn.query(
    `CREATE OR REPLACE TABLE "${tableName}" AS SELECT * FROM read_csv('${normVirtualName}', auto_detect=false, delim=',', quote='"', escape='"', header=false, columns={${columnsSpec}}, null_padding=true, ignore_errors=true);`
  );
}

function formatCellValue(val) {
  if (val === null || val === undefined) return "NULL";
  if (typeof val === "bigint") return val.toString();
  if (val instanceof Date) return val.toISOString();
  if (typeof val === "object") {
    try {
      return JSON.stringify(val, (_, v) => (typeof v === "bigint" ? v.toString() : v));
    } catch {
      return String(val);
    }
  }
  return String(val);
}

function isDatasetMaterial(material) {
  if (!material) return false;
  if (material.type === "DATASET") return true;
  const target = `${material.url || ""} ${material.title || ""}`.toLowerCase();
  return /\.(csv|xlsx|xls)(\?|$|\s)/.test(target);
}

export function SqlSandbox({ caseMaterials = [], canInsertToAnswer = false, onInsertText }) {
  const dbRef = useRef(null);
  const connRef = useRef(null);
  const workerRef = useRef(null);

  const [engineReady, setEngineReady] = useState(false);
  const [engineError, setEngineError] = useState("");
  const [loadingData, setLoadingData] = useState(false);
  const [runningQuery, setRunningQuery] = useState(false);

  const [tables, setTables] = useState([]);
  const [sqlText, setSqlText] = useState("SELECT 1 AS check_connection;");
  const [queryResult, setQueryResult] = useState(null);
  const [queryError, setQueryError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    let cancelled = false;
    let localWorker = null;
    let localDb = null;
    let localConn = null;

    async function initDuckDb() {
      try {
        const bundle = await duckdb.selectBundle(MANUAL_BUNDLES);
        if (cancelled) return;

        localWorker = new Worker(bundle.mainWorker);
        const logger = new duckdb.ConsoleLogger(duckdb.LogLevel.WARNING);
        localDb = new duckdb.AsyncDuckDB(logger, localWorker);
        await localDb.instantiate(bundle.mainModule, bundle.pthreadWorker);

        if (cancelled) {
          await localDb.terminate();
          localWorker.terminate();
          return;
        }

        localConn = await localDb.connect();
        if (cancelled) {
          await localConn.close();
          await localDb.terminate();
          localWorker.terminate();
          return;
        }

        workerRef.current = localWorker;
        dbRef.current = localDb;
        connRef.current = localConn;
        setEngineReady(true);
      } catch (err) {
        if (!cancelled) {
          setEngineError(err?.message || "Не удалось инициализировать DuckDB-Wasm в браузере");
        }
      }
    }

    initDuckDb();

    return () => {
      cancelled = true;
      setEngineReady(false);
      const conn = connRef.current;
      const db = dbRef.current;
      const worker = workerRef.current;
      connRef.current = null;
      dbRef.current = null;
      workerRef.current = null;

      Promise.resolve()
        .then(() => conn?.close())
        .catch(() => {})
        .then(() => db?.terminate())
        .catch(() => {})
        .finally(() => {
          worker?.terminate();
        });
    };
  }, []);

  const refreshSchema = useCallback(async () => {
    const conn = connRef.current;
    if (!conn) return [];

    const tablesRes = await conn.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'main' ORDER BY table_name;"
    );
    const tableNames = tablesRes.toArray().map((row) => String(row.toJSON().table_name));

    const detailed = [];
    for (const tableName of tableNames) {
      const safeIdent = tableName.replace(/"/g, '""');
      const descRes = await conn.query(`DESCRIBE "${safeIdent}";`);
      const columns = descRes.toArray().map((row) => {
        const json = row.toJSON();
        return {
          name: String(json.column_name),
          type: String(json.column_type),
        };
      });
      detailed.push({ name: tableName, columns });
    }

    setTables(detailed);
    return detailed;
  }, []);

  const ingestArrayBuffer = useCallback(
    async (fileName, arrayBuffer) => {
      const db = dbRef.current;
      const conn = connRef.current;
      if (!db || !conn) {
        throw new Error("Движок DuckDB-Wasm еще не готов");
      }

      const lower = fileName.toLowerCase();
      const existingSet = new Set(tables.map((t) => t.name));
      const createdTables = [];

      if (lower.endsWith(".csv")) {
        const tableName = makeSafeTableName(fileName, existingSet);
        existingSet.add(tableName);
        const decodedCsv = decodeCsvBuffer(arrayBuffer);
        await loadCsvTextIntoDuckDb(db, conn, tableName, decodedCsv);
        createdTables.push(tableName);
      } else if (lower.endsWith(".xlsx") || lower.endsWith(".xls")) {
        const workbook = XLSX.read(arrayBuffer, { type: "array" });
        const sheetNames = workbook.SheetNames || [];
        if (sheetNames.length === 0) {
          throw new Error("В Excel-файле не найдено ни одного листа");
        }

        const baseName = fileName.replace(/\.[^.]+$/, "");
        for (let idx = 0; idx < sheetNames.length; idx += 1) {
          const sheetName = sheetNames[idx];
          const sheet = workbook.Sheets[sheetName];
          const csvContent = XLSX.utils.sheet_to_csv(sheet, { FS: ",", RS: "\n", blankrows: false });
          if (!csvContent || !csvContent.trim()) {
            continue;
          }

          const rawTableLabel = sheetNames.length === 1 ? baseName : `${baseName}_${sheetName}`;
          const tableName = makeSafeTableName(rawTableLabel, existingSet);
          existingSet.add(tableName);

          await loadCsvTextIntoDuckDb(db, conn, tableName, csvContent);
          createdTables.push(tableName);
        }

        if (createdTables.length === 0) {
          throw new Error("Листы Excel-файла оказались пустыми");
        }
      } else {
        throw new Error("Поддерживаются только файлы .csv, .xlsx и .xls");
      }

      await refreshSchema();
      if (createdTables.length > 0) {
        setSqlText(`SELECT * FROM "${createdTables[0]}" LIMIT 50;`);
        setStatusMessage(`Загружены таблицы: ${createdTables.join(", ")}`);
      }
    },
    [refreshSchema, tables]
  );

  const handleLocalFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setLoadingData(true);
    setQueryError("");
    setStatusMessage("");
    try {
      const buffer = await file.arrayBuffer();
      await ingestArrayBuffer(file.name, buffer);
    } catch (err) {
      setQueryError(err?.message || "Не удалось загрузить файл в песочницу");
    } finally {
      setLoadingData(false);
    }
  };

  const handleLoadCaseMaterial = async (material) => {
    if (!material?.url) return;
    setLoadingData(true);
    setQueryError("");
    setStatusMessage("");

    try {
      let targetUrl = material.url;
      if (!targetUrl.startsWith("http://") && !targetUrl.startsWith("https://")) {
        const res = await api.get(`/files/download-url?key=${encodeURIComponent(targetUrl)}`);
        targetUrl = res.downloadUrl;
      }

      const response = await fetch(targetUrl);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} при скачивании датасета`);
      }
      const buffer = await response.arrayBuffer();
      const fileName = extractFileName(material.url) || material.title || "dataset.csv";
      await ingestArrayBuffer(fileName, buffer);
    } catch (err) {
      setQueryError(
        `Не удалось загрузить датасет "${material.title}": ${err?.message || "файл недоступен"}. Вы можете загрузить локальный файл .xlsx или .csv с компьютера.`
      );
    } finally {
      setLoadingData(false);
    }
  };

  const handleRunQuery = async () => {
    const conn = connRef.current;
    const trimmed = sqlText.trim();
    if (!conn || !trimmed) return;

    setRunningQuery(true);
    setQueryError("");
    try {
      const t0 = performance.now();
      const arrowResult = await conn.query(trimmed);
      const elapsedMs = Math.round((performance.now() - t0) * 10) / 10;

      const columns = arrowResult.schema.fields.map((f) => ({
        name: f.name,
        type: String(f.type),
      }));
      const rawRows = arrowResult.toArray();
      const totalRows = rawRows.length;
      const slicedRows = rawRows.slice(0, MAX_DISPLAY_ROWS).map((row) => {
        const obj = row.toJSON();
        return columns.map((col) => formatCellValue(obj[col.name]));
      });

      setQueryResult({
        columns,
        rows: slicedRows,
        totalRows,
        truncated: totalRows > MAX_DISPLAY_ROWS,
        elapsedMs,
      });
      await refreshSchema();
    } catch (err) {
      setQueryError(err?.message || "Ошибка выполнения SQL-запроса");
    } finally {
      setRunningQuery(false);
    }
  };

  const handleInsertSql = () => {
    if (!sqlText.trim() || !onInsertText) return;
    onInsertText(`SQL-запрос:\n\`\`\`sql\n${sqlText.trim()}\n\`\`\``);
  };

  const handleInsertResult = () => {
    if (!queryResult || queryResult.columns.length === 0 || !onInsertText) return;
    const cols = queryResult.columns.map((c) => c.name);
    const previewRows = queryResult.rows.slice(0, MAX_INSERT_ROWS);

    const headerLine = cols.join(" | ");
    const separatorLine = cols.map(() => "---").join(" | ");
    const bodyLines = previewRows.map((row) => row.join(" | "));

    const suffix =
      queryResult.totalRows > MAX_INSERT_ROWS
        ? `\n(показаны первые ${MAX_INSERT_ROWS} из ${queryResult.totalRows} строк)`
        : "";

    onInsertText(
      `Результат SQL-запроса (${queryResult.totalRows} строк):\n${headerLine}\n${separatorLine}\n${bodyLines.join("\n")}${suffix}`
    );
  };

  const datasetMaterials = caseMaterials.filter(isDatasetMaterial);

  if (engineError) {
    return (
      <div className={s.errorBox}>
        <AlertCircle size={16} />
        <span>{engineError}</span>
      </div>
    );
  }

  return (
    <div className={s.sandbox}>
      <div className={s.topPanel}>
        <div className={s.engineBadge}>
          <Database size={14} />
          {engineReady ? (
            <span>DuckDB-Wasm готов (вычисления выполняются локально в браузере)</span>
          ) : (
            <span className={s.loadingInline}>
              <LoaderCircle size={14} className={s.spin} /> Инициализация DuckDB-Wasm...
            </span>
          )}
        </div>

        <div className={s.uploadActions}>
          <label className={s.uploadBtn}>
            {loadingData ? <LoaderCircle size={14} className={s.spin} /> : <Upload size={14} />}
            {loadingData ? "Обработка файла..." : "Загрузить .xlsx / .xls / .csv"}
            <input
              type="file"
              disabled={!engineReady || loadingData}
              accept=".csv,.xlsx,.xls"
              onChange={handleLocalFileChange}
            />
          </label>
        </div>
      </div>

      {datasetMaterials.length > 0 && (
        <div className={s.materialsStrip}>
          <span>Датасеты из материалов кейса:</span>
          <div className={s.materialBtns}>
            {datasetMaterials.map((mat, idx) => (
              <button
                key={idx}
                type="button"
                className={s.materialLoadBtn}
                disabled={!engineReady || loadingData}
                onClick={() => handleLoadCaseMaterial(mat)}
              >
                <Download size={12} /> {mat.title}
              </button>
            ))}
          </div>
        </div>
      )}

      {statusMessage && <div className={s.statusBox}>{statusMessage}</div>}
      {queryError && (
        <div className={s.errorBox} role="alert">
          <AlertCircle size={15} />
          <span>{queryError}</span>
        </div>
      )}

      <div className={s.workspaceGrid}>
        <aside className={s.schemaPanel}>
          <h3><Table2 size={14} /> Таблицы ({tables.length})</h3>
          {tables.length === 0 ? (
            <p className={s.emptySchema}>
              Загрузите CSV или Excel-файл, чтобы увидеть таблицы и типы колонок.
            </p>
          ) : (
            <div className={s.tableList}>
              {tables.map((t) => (
                <div key={t.name} className={s.tableCard}>
                  <button
                    type="button"
                    className={s.tableNameBtn}
                    onClick={() => setSqlText(`SELECT * FROM "${t.name}" LIMIT 50;`)}
                    title="Подставить SELECT-запрос"
                  >
                    {t.name}
                  </button>
                  <ul className={s.columnList}>
                    {t.columns.map((c) => (
                      <li key={c.name}>
                        <span>{c.name}</span>
                        <small>{c.type}</small>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </aside>

        <div className={s.editorSection}>
          <div className={s.editorWrap}>
            <textarea
              rows={7}
              value={sqlText}
              onChange={(e) => setSqlText(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                  e.preventDefault();
                  handleRunQuery();
                }
              }}
              placeholder="Введите SQL-запрос (Ctrl+Enter для запуска)..."
              spellCheck={false}
            />
            <div className={s.editorToolbar}>
              <button
                type="button"
                className={s.runBtn}
                disabled={!engineReady || runningQuery || !sqlText.trim()}
                onClick={handleRunQuery}
              >
                {runningQuery ? <LoaderCircle size={14} className={s.spin} /> : <Play size={14} />}
                Выполнить (Ctrl+Enter)
              </button>

              {canInsertToAnswer && (
                <div className={s.insertGroup}>
                  <button
                    type="button"
                    className={s.insertBtn}
                    disabled={!sqlText.trim()}
                    onClick={handleInsertSql}
                  >
                    <ClipboardCopy size={13} /> Вставить SQL в ответ
                  </button>
                  <button
                    type="button"
                    className={s.insertBtn}
                    disabled={!queryResult || queryResult.columns.length === 0}
                    onClick={handleInsertResult}
                  >
                    <ClipboardCopy size={13} /> Вставить результат в ответ
                  </button>
                </div>
              )}
            </div>
          </div>

          {queryResult && (
            <div className={s.resultBox}>
              <div className={s.resultMeta}>
                <span>
                  Строк: <b>{queryResult.totalRows}</b>
                  {queryResult.truncated ? ` (показаны первые ${MAX_DISPLAY_ROWS})` : ""}
                </span>
                <span>Время выполнения: <b>{queryResult.elapsedMs} мс</b></span>
              </div>

              {queryResult.columns.length === 0 ? (
                <p className={s.emptySchema}>Запрос выполнен успешно (нет возвращаемых колонок).</p>
              ) : (
                <div className={s.tableScroll}>
                  <table className={s.resultTable}>
                    <thead>
                      <tr>
                        {queryResult.columns.map((col, idx) => (
                          <th key={idx}>
                            <span>{col.name}</span>
                            <small>{col.type}</small>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {queryResult.rows.map((row, rIdx) => (
                        <tr key={rIdx}>
                          {row.map((cell, cIdx) => (
                            <td key={cIdx} className={cell === "NULL" ? s.nullCell : undefined}>
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}