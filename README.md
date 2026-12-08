# Gentabo — Evidence-Grounded, Multi-Tenant RAG

**A document intelligence assistant designed to know when the evidence is not there.**

Gentabo turns an organisation's documents into a searchable, conversational knowledge base. It ingests business files—including scanned PDFs and images—retrieves relevant passages using hybrid search, and generates answers with source references. When the retrieved evidence does not meet the configured relevance thresholds, Gentabo abstains **before calling the answer-generation model**.

This is a portfolio engineering project focused on the parts of RAG that are easy to overlook: document extraction, OCR, retrieval quality, refusal behavior, citation reliability, multilingual search, and tenant isolation.

---

## Why Gentabo is different

Many RAG demos connect a vector database to an LLM and rely on prompting to discourage hallucinations. Gentabo makes grounding a system-level concern:

- **Evidence-gated generation:** relevance is evaluated before the answer model is called. Weak retrieval results trigger an abstention response.
- **Hybrid retrieval:** semantic similarity and PostgreSQL full-text search complement one another; Reciprocal Rank Fusion combines their rankings.
- **Separate ranking and relevance signals:** RRF determines ordering, while calibrated dense and lexical signals determine whether the evidence is strong enough to answer.
- **Reranking and faithfulness checks:** an optional reranking pass improves the shortlist, and a post-generation check evaluates whether answer claims are supported by retrieved passages.
- **Honest citation status:** native Anthropic citations are distinguished from OpenAI's parsed and range-checked citation markers. The UI/API does not label both as equally verified.
- **Tenant-scoped data access:** documents, chunks, conversations, users, and retrieval are scoped to the authenticated tenant.

The goal is not to claim that an LLM can never hallucinate. It is to build multiple explicit controls around the model and make the system's evidence and limitations visible.

## Product capabilities

### Document ingestion and OCR

Upload and index:

| Format | Handling |
|---|---|
| PDF | Page-aware text extraction; OCR fallback for scanned or image-only pages |
| DOCX | Paragraphs, headings, and tables |
| PPTX | Slide content and speaker notes |
| XLSX / XLSM | Workbook and worksheet content |
| CSV | Tabular text extraction |
| TXT / Markdown | Plain-text extraction |
| PNG, JPG, JPEG, WEBP, TIFF, BMP | Vision-based OCR |

**OCR is a fallback, not the default.** PyMuPDF first extracts text from each PDF page. Pages with insufficient extractable text are rendered and transcribed using a vision model. Born-digital pages do not incur OCR calls. OCR concurrency and the maximum number of pages per document are configurable.

### Retrieval and answering

- Dense vector search with pgvector cosine similarity.
- PostgreSQL full-text search for exact terms, identifiers, names, and codes.
- Reciprocal Rank Fusion (RRF) to combine retrieval rankings.
- Configurable dense and lexical relevance floors for abstention.
- Conversational query rewriting for follow-up questions.
- Bounded multi-hop query planning for genuinely compound questions.
- Optional LLM-based reranking of retrieved passages.
- Optional post-generation faithfulness checking.
- Server-sent event (SSE) streaming for chat responses.

### Sources and administration

- Page-aware chunks preserve document location through ingestion and retrieval.
- Answers include source references that can be inspected in the interface.
- The source panel exposes the passages considered by retrieval and their scores.
- Admin tools manage documents, categories, users, tenant settings, and the assistant's voice prompt.
- Retrieval evaluation tools measure recall and refusal behavior against a labelled question set.

## Architecture

```text
                         Gentabo
                            |
              +-------------+-------------+
              |                           |
          React + Vite                 FastAPI
          TypeScript                       |
              |                 Authentication / Tenant scope
              |                           |
              +------ REST API / SSE -----+
                                          |
                          +---------------+---------------+
                          |                               |
                    Document pipeline                Chat pipeline
                          |                               |
                 File validation                    Query planning
                          |                               |
                 Text extraction                  Query rewriting
                          |                               |
                OCR when needed                  Embedding generation
                          |                               |
                   Page-aware                    +--------+--------+
                     blocks                      |                 |
                          |                  pgvector search   PostgreSQL FTS
                       Chunking                    |                 |
                          |                        +--------+--------+
                     Embeddings                            |
                          |                         Reciprocal Rank
                     PostgreSQL                         Fusion
                    + pgvector                            |
                                                   Relevance / abstention
                                                            |
                                                      Reranking
                                                            |
                                                  LLM answer generation
                                                            |
                                               Citations / faithfulness
                                                            |
                                                    SSE response
```

## Technology

| Layer | Technologies |
|---|---|
| Backend API | Python, FastAPI, SQLAlchemy 2 async |
| Database | PostgreSQL, pgvector, asyncpg |
| Schema management | Alembic |
| Embeddings | OpenAI `text-embedding-3-large`, requested at 1,536 dimensions |
| Generation | Pluggable OpenAI or Anthropic provider |
| OCR | PyMuPDF page rendering + vision model transcription |
| Document parsing | PyMuPDF, python-docx, python-pptx, openpyxl |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS |
| Delivery | Docker multi-stage build; FastAPI serves the built frontend |

## Engineering decisions

### 1. Abstention is based on relevance, not rank

RRF is useful for combining ranked lists, but its score represents rank contribution—not an absolute measure of relevance. A top-ranked passage can still be a poor match when every candidate is poor.

Gentabo therefore uses RRF to order candidates and calibrated similarity signals to decide whether the system should answer. It abstains when both configured relevance signals are below their respective floors. The answer-generation model is not called for an abstained query.

### 2. Multilingual full-text search

The full-text index uses PostgreSQL's `simple` configuration with accent normalization rather than assuming English stemming. Query construction removes a small set of English and French stopwords and ORs the remaining terms, avoiding an overly restrictive all-terms-must-match query.

Cross-language retrieval is still corpus- and query-dependent; users generally get the strongest results when asking in the language used by the source documents.

### 3. Citation reliability depends on the provider

- **Anthropic:** the integration uses native document citations and source offsets. These are reported as verified citations.
- **OpenAI:** the model emits citation markers for retrieved passages. Gentabo parses and range-checks those markers, but cannot independently prove that a cited passage entails every associated claim. These are reported as unverified citations.

The application exposes this distinction rather than presenting the two mechanisms as equivalent.

### 4. Retrieval is evaluated, not just tuned by intuition

The evaluation workflow accepts JSONL cases containing a question and the expected source document—or `null` for an unanswerable question. It reports retrieval recall, wrongly refused answerable questions, correctly refused unanswerable questions, and a threshold sweep.

The current threshold defaults were tuned on a small synthetic corpus. They are starting points, not universal values: a real deployment should build an evaluation set from its own documents and tune the floors accordingly.

## Local development

### Prerequisites

- Python 3.14
- Node.js 22 or compatible with the Vite toolchain
- PostgreSQL with the pgvector extension
- An OpenAI API key for embeddings; generation can use OpenAI or Anthropic

### 1. Configure the backend

Create a database with pgvector enabled, then copy the environment template:

```bash
cp .env.example backend/.env
```

Set at least:

```env
DATABASE_URL=postgresql://USER:PASSWORD@HOST/DATABASE
JWT_SECRET=<a-long-random-secret>
OPENAI_API_KEY=<your-openai-key>
LLM_PROVIDER=openai
```

For Anthropic generation, set `LLM_PROVIDER=anthropic` and provide `ANTHROPIC_API_KEY`. OpenAI remains required for embeddings and the configured OCR/vision workflow.

Use a direct PostgreSQL connection URL for local development; the project configuration notes explain the asyncpg/PgBouncer transaction-pooling constraint.

### 2. Install and migrate

```bash
cd backend
python -m venv .venv
# Activate the virtual environment, then:
pip install -r requirements.txt
alembic upgrade head
python -m app.seed --tenant "Example Organisation" --email admin@example.com
uvicorn app.main:app --reload
```

The seed command creates the initial tenant and administrator; public self-registration is intentionally not part of the current design.

### 3. Run the frontend

In a second terminal:

```bash
cd web
npm install
npm run dev
```

Open the Vite development URL (normally `http://localhost:5173`). The development server proxies API requests to FastAPI.

API documentation is available at `http://localhost:8000/docs`; the health endpoint is `/health`.

## Retrieval evaluation

Create a JSONL file with one case per line:

```json
{"question":"How often is the equipment replaced?","expect":"employee-handbook.pdf"}
{"question":"What is the company's parental leave policy?","expect":null}
```

Run the evaluation script from the backend directory:

```bash
python -m scripts.eval_retrieval evals/example.jsonl
```

The expected filename should match a document in the selected tenant's corpus. Use a representative evaluation set containing both answerable and unanswerable questions. Tune the relevance floors against that set before relying on abstention behavior in a real deployment.

The admin-only `POST /api/retrieval/preview` endpoint also exposes retrieval candidates, scores, and the abstention decision for a single query.

## Deployment

The root Dockerfile builds the React application and packages its static output into the FastAPI image. The container serves both frontend and API from one origin.

See **[DEPLOY.md](DEPLOY.md)** for the Dokploy deployment guide, environment configuration, persistent upload volume, initial admin setup, and operational notes.

Important deployment requirements:

- Set a unique, high-entropy `JWT_SECRET`; never use the example value.
- Supply API keys through deployment environment variables, not source control.
- Mount persistent storage at the configured storage path so uploaded originals survive redeployments.
- Tune retrieval thresholds using a representative tenant corpus.
- Monitor OCR usage: scanned pages invoke a vision model and have real latency and API costs.

## Project status and limitations

Gentabo is an actively developed portfolio project. The codebase includes the end-to-end ingestion, retrieval, chat, administration, evaluation, and Docker deployment paths. The README's benchmark and threshold notes refer to a small synthetic evaluation corpus; they are not independent validation on arbitrary production datasets.

RAG quality depends on document quality, OCR legibility, corpus composition, retrieval configuration, and the selected generation provider. Citation validation also differs by provider, as described above. Production use requires deployment-specific security review, operational monitoring, and evaluation with representative data.

## License

This repository's original source code and documentation are licensed under the MIT License. See [LICENSE](LICENSE). Third-party packages and services remain subject to their respective licenses and terms.
