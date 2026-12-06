import { chatResponseSchema } from "../validators/documentSchemas.js";
import { answerDocumentQuestion } from "./geminiService.js";

const synonyms = new Map([
  ["expiry", ["expiry", "expire", "valid", "validity", "till", "end"]],
  ["license", ["license", "licence", "number", "dl"]],
  ["vehicle", ["vehicle", "class", "authorised", "authorized", "drive", "driving", "coc"]],
  ["birth", ["birth", "dob", "born"]],
  ["address", ["address", "residence", "resident"]],
  ["issue", ["issue", "issued", "date"]],
]);

const stopWords = new Set(["what", "is", "the", "a", "an", "of", "this", "person", "their", "to", "on", "for", "and", "in", "please", "tell", "me"]);

function termsFor(question) {
  const raw = question.toLocaleLowerCase().match(/[a-z0-9]+/g) ?? [];
  const expanded = new Set(raw.filter((word) => !stopWords.has(word)));
  for (const words of synonyms.values()) {
    if (raw.some((word) => words.includes(word))) words.forEach((word) => expanded.add(word));
  }
  return expanded;
}

export function retrieveChunks(pages, question, maxContextChars = 12_000) {
  const chunks = [];
  for (const page of pages) {
    const lines = page.text.split(/\r?\n/);
    let start = 0;
    while (start < lines.length) {
      let end = start;
      let text = "";
      while (end < lines.length) {
        const next = text ? `${text}\n${lines[end]}` : lines[end];
        if (next.length > 1800 && text) break;
        text = next;
        end += 1;
      }
      if (text.trim()) chunks.push({ pageNumber: page.pageNumber, text });
      if (end === lines.length) break;
      start = end > start + 1 ? end - 1 : end;
    }
  }
  const selected = chunks.length <= 8 && chunks.reduce((sum, chunk) => sum + chunk.text.length, 0) <= maxContextChars
    ? chunks
    : chunks
      .map((chunk) => ({
        ...chunk,
        score: [...termsFor(question)].reduce(
          (score, term) => score + (chunk.text.toLocaleLowerCase().includes(term) ? 1 : 0),
          0,
        ),
      }))
      .sort((a, b) => b.score - a.score)
      .filter((chunk) => chunk.score > 0)
      .slice(0, 8)
      .sort((a, b) => a.pageNumber - b.pageNumber);
  let remaining = maxContextChars;
  return selected.flatMap((chunk) => {
    if (remaining <= 0) return [];
    const text = chunk.text.slice(0, remaining);
    remaining -= text.length;
    return [{ pageNumber: chunk.pageNumber, text }];
  });
}

function unsupportedAnswer() {
  return {
    answer: "I couldn't find that information in the uploaded document.",
    citations: [],
    notFound: true,
  };
}

function meaningfulTokens(text) {
  return (text.toLocaleLowerCase().match(/[a-z0-9]+/g) ?? [])
    .filter((token) => !stopWords.has(token));
}

function expiryAnswerFromChunks(question, chunks) {
  if (!/\b(expir\w*|valid(?:ity)?|till|until|through|thru|upto)\b/i.test(question)) return null;

  const directLabel = /^\s*(?:date\s+of\s+expiry|expiry\s+date|valid\s*(?:till(?:\s+date)?|through|thru|until|up\s*to|upto)|validity)\s*[:：-]\s*(.+)$/i;
  const datePattern = /\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}[./-]\d{1,2}[./-]\d{2,4})\b/g;
  const matches = [];

  for (const chunk of chunks) {
    const lines = chunk.text.split(/\r?\n/);
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index].trim();
      const labeledValue = directLabel.exec(line);
      if (labeledValue) {
        const dates = labeledValue[1].match(datePattern) ?? [];
        if (dates.length) {
          matches.push({ pageNumber: chunk.pageNumber, excerpt: line, value: dates.join(", ") });
        }
        continue;
      }

      const headerCells = line.split(/\s*\|\s*|\t/);
      const expiryColumn = headerCells.findIndex((cell) =>
        /^(?:valid\s*(?:till|through|thru|until|up\s*to|upto)|expiry\s*date|date\s*of\s*expiry)$/i.test(cell.trim()),
      );
      if (expiryColumn < 0 || !/class|vehicle/i.test(line)) continue;

      for (let rowIndex = index + 1; rowIndex < lines.length; rowIndex += 1) {
        const row = lines[rowIndex].trim();
        if (!row) break;
        const cells = row.split(/\s*\|\s*|\t/);
        const expiryDate = cells[expiryColumn]?.match(datePattern)?.[0];
        if (!expiryDate) continue;
        const className = cells[0]?.trim();
        matches.push({
          pageNumber: chunk.pageNumber,
          excerpt: row,
          value: className ? `${className}: ${expiryDate}` : expiryDate,
        });
      }
    }
  }

  if (!matches.length) return null;
  return {
    answer: matches.length === 1
      ? matches[0].value
      : matches.map(({ value }) => value).join("; "),
    citations: matches.map(({ pageNumber, excerpt }) => ({ pageNumber, excerpt })),
    notFound: false,
  };
}

export async function answerQuestion(question, pages, generateAnswer = answerDocumentQuestion) {
  const chunks = retrieveChunks(pages, question);
  if (!chunks.length) return unsupportedAnswer();
  const parsed = chatResponseSchema.parse(await generateAnswer(question, chunks));
  if (parsed.notFound || !parsed.citations.length) {
    return expiryAnswerFromChunks(question, chunks) ?? unsupportedAnswer();
  }
  const verified = parsed.citations.filter((citation) =>
    chunks.some(
      (chunk) =>
        chunk.pageNumber === citation.pageNumber && chunk.text.includes(citation.excerpt),
    ),
  );
  if (!verified.length) return expiryAnswerFromChunks(question, chunks) ?? unsupportedAnswer();
  const sourceTokens = new Set(verified.flatMap((citation) => meaningfulTokens(citation.excerpt)));
  const answerTokens = meaningfulTokens(parsed.answer);
  if (!answerTokens.length || answerTokens.some((token) => !sourceTokens.has(token))) {
    return expiryAnswerFromChunks(question, chunks) ?? unsupportedAnswer();
  }
  return { answer: parsed.answer, citations: verified, notFound: false };
}
