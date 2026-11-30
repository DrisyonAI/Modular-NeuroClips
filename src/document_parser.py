"""
Universal Document Parser and Pedagogical Scene Slicer.
Extracts clean narration prose from .txt, .md, .srt, .vtt, .docx, .pdf, .pptx,
.xlsx, .html, and .csv documents (using microsoft/markitdown when available with
lightweight built-in fallbacks), and decomposes text into bounded pedagogical scenes.
"""
import csv
import html as html_lib
import io
import re
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import List, Optional
from pydantic import BaseModel, Field


class ParsedDocumentScene(BaseModel):
    """A bounded pedagogical scene derived from raw document text."""
    scene_id: int
    title: str
    narration: str
    word_count: int
    estimated_duration_sec: float = Field(..., description="Estimated duration based on average 150 words per minute")


class DocumentParseResult(BaseModel):
    """Structured parse output representing the entire decomposed document."""
    document_title: str
    total_scenes: int
    total_words: int
    scenes: List[ParsedDocumentScene]


class DocumentParser:
    """Extracts narrative text and slices into pedagogical scenes."""

    SUPPORTED_EXTENSIONS = (
        ".txt", ".md", ".srt", ".vtt", ".docx", ".pdf",
        ".pptx", ".xlsx", ".html", ".htm", ".csv",
    )

    @staticmethod
    def _strip_markdown(text: str) -> str:
        """Strips markdown images, links, and inline formatting tokens."""
        text = re.sub(r"!\[.*?\]\(.*?\)", "", text)
        text = re.sub(r"\[(.*?)\]\(.*?\)", r"\1", text)
        text = re.sub(r"[*_~`#]", " ", text)
        return text

    @classmethod
    def extract_text_from_txt_or_md(cls, file_path: Path) -> str:
        """Reads plain text or markdown files and strips formatting artifacts."""
        text = file_path.read_text(encoding="utf-8", errors="ignore")
        return cls._strip_markdown(text)

    @staticmethod
    def extract_text_from_subtitle(file_path: Path) -> str:
        """Strips sequence numbers, WebVTT headers, and cue timestamps from .srt/.vtt files."""
        raw_text = file_path.read_text(encoding="utf-8", errors="ignore")
        clean_lines = []
        for line in raw_text.splitlines():
            stripped = line.strip()
            if not stripped or stripped.isdigit() or "-->" in stripped or stripped.startswith("WEBVTT"):
                continue
            clean_lines.append(stripped)
        return " ".join(clean_lines)

    @classmethod
    def extract_text_with_markitdown(cls, file_path: Path) -> Optional[str]:
        """Attempts conversion via microsoft/markitdown if installed; returns None otherwise."""
        try:
            from markitdown import MarkItDown  # type: ignore
        except ImportError:
            return None
        try:
            converter = MarkItDown()
            result = converter.convert(str(file_path))
            markdown_text = getattr(result, "text_content", None) or getattr(result, "markdown", None) or ""
            # Reject MarkItDown's generic ZipConverter fallback that dumps raw XML/paths.
            if (
                markdown_text.lstrip().startswith("Content from the zip file")
                or "<p:sld" in markdown_text
                or "<w:document" in markdown_text
            ):
                return None
            cleaned = cls._strip_markdown(markdown_text).strip()
            return cleaned or None
        except Exception:
            return None

    @staticmethod
    def extract_text_from_docx(file_path: Path) -> str:
        """Extracts text paragraphs from Word .docx without external dependencies via zip XML."""
        paragraphs = []
        try:
            with zipfile.ZipFile(file_path) as z:
                xml_content = z.read("word/document.xml")
                tree = ET.fromstring(xml_content)
                namespaces = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
                for p in tree.iterfind(".//w:p", namespaces):
                    texts = [node.text for node in p.iterfind(".//w:t", namespaces) if node.text]
                    if texts:
                        paragraphs.append("".join(texts))
        except Exception as e:
            raise ValueError(f"Failed to parse .docx file: {e}")
        return "\n".join(paragraphs)

    @staticmethod
    def extract_text_from_pptx(file_path: Path) -> str:
        """Extracts slide text and speaker notes from .pptx archives without extra dependencies."""
        chunks: List[str] = []
        ns = {"a": "http://schemas.openxmlformats.org/drawingml/2006/main"}

        def _entry_num(name: str) -> int:
            m = re.search(r"(\d+)\.xml$", name)
            return int(m.group(1)) if m else 0

        try:
            with zipfile.ZipFile(file_path) as z:
                slide_files = sorted(
                    [n for n in z.namelist() if re.match(r"^ppt/slides/slide\d+\.xml$", n)],
                    key=_entry_num,
                )
                for slide_name in slide_files:
                    tree = ET.fromstring(z.read(slide_name))
                    texts = [t.text.strip() for t in tree.iterfind(".//a:t", ns) if t.text and t.text.strip()]
                    if texts:
                        chunks.append(" ".join(texts))
                note_files = sorted(
                    [n for n in z.namelist() if re.match(r"^ppt/notesSlides/notesSlide\d+\.xml$", n)],
                    key=_entry_num,
                )
                for note_name in note_files:
                    tree = ET.fromstring(z.read(note_name))
                    texts = [t.text.strip() for t in tree.iterfind(".//a:t", ns) if t.text and t.text.strip()]
                    if texts:
                        chunks.append(" ".join(texts))
        except Exception as e:
            raise ValueError(f"Failed to parse .pptx file: {e}")
        return "\n".join(chunks)

    @staticmethod
    def extract_text_from_xlsx(file_path: Path) -> str:
        """Extracts worksheet cell values from Excel .xlsx using openpyxl."""
        try:
            import openpyxl
            wb = openpyxl.load_workbook(str(file_path), data_only=True, read_only=True)
            rows: List[str] = []
            try:
                for sheet in wb.worksheets:
                    for row in sheet.iter_rows(values_only=True):
                        cells = [str(c).strip() for c in row if c is not None and str(c).strip()]
                        if cells:
                            rows.append(" ".join(cells))
            finally:
                wb.close()
            return "\n".join(rows)
        except Exception as e:
            raise ValueError(f"Failed to parse .xlsx file: {e}")

    @staticmethod
    def extract_text_from_html(file_path: Path) -> str:
        """Extracts readable prose from HTML/HTM files by stripping scripts, styles, and tags."""
        raw = file_path.read_text(encoding="utf-8", errors="ignore")
        raw = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", raw, flags=re.IGNORECASE | re.DOTALL)
        raw = re.sub(r"<[^>]+>", " ", raw)
        return html_lib.unescape(raw)

    @staticmethod
    def extract_text_from_csv(file_path: Path) -> str:
        """Extracts readable rows from CSV files."""
        raw = file_path.read_text(encoding="utf-8", errors="ignore")
        reader = csv.reader(io.StringIO(raw))
        return "\n".join(" ".join(cell.strip() for cell in row if cell.strip()) for row in reader)

    @classmethod
    def extract_text_from_pdf(cls, file_path: Path) -> str:
        """Extracts text from PDF using pypdf, falling back to MarkItDown or byte-stream regex."""
        try:
            import pypdf
            reader = pypdf.PdfReader(str(file_path))
            pages_text = [page.extract_text() or "" for page in reader.pages]
            joined = "\n".join(pages_text).strip()
            if joined:
                return joined
        except ImportError:
            pass
        md_text = cls.extract_text_with_markitdown(file_path)
        if md_text:
            return md_text
        content = file_path.read_bytes()
        text_chunks = re.findall(rb"\(([\w\s.,;:!?-]{4,})\)\s*Tj", content)
        if text_chunks:
            return "\n".join(chunk.decode("utf-8", errors="ignore") for chunk in text_chunks)
        raise RuntimeError("pypdf or markitdown is required for robust PDF text extraction.")

    @classmethod
    def extract_text(cls, file_path: Path) -> str:
        """Dispatcher method based on file suffix."""
        suffix = file_path.suffix.lower()
        if suffix in [".txt", ".md"]:
            return cls.extract_text_from_txt_or_md(file_path)
        if suffix in [".srt", ".vtt"]:
            return cls.extract_text_from_subtitle(file_path)
        if suffix == ".docx":
            try:
                text = cls.extract_text_from_docx(file_path)
                if text.strip():
                    return text
            except ValueError:
                md_text = cls.extract_text_with_markitdown(file_path)
                if md_text:
                    return md_text
                raise
            return cls.extract_text_with_markitdown(file_path) or ""
        if suffix == ".pdf":
            return cls.extract_text_from_pdf(file_path)
        if suffix == ".pptx":
            try:
                text = cls.extract_text_from_pptx(file_path)
                if text.strip():
                    return text
            except ValueError:
                md_text = cls.extract_text_with_markitdown(file_path)
                if md_text:
                    return md_text
                raise
            return cls.extract_text_with_markitdown(file_path) or ""
        if suffix == ".xlsx":
            try:
                text = cls.extract_text_from_xlsx(file_path)
                if text.strip():
                    return text
            except ValueError:
                md_text = cls.extract_text_with_markitdown(file_path)
                if md_text:
                    return md_text
                raise
            return cls.extract_text_with_markitdown(file_path) or ""
        if suffix in [".html", ".htm"]:
            return cls.extract_text_with_markitdown(file_path) or cls.extract_text_from_html(file_path)
        if suffix == ".csv":
            return cls.extract_text_from_csv(file_path)
        raise ValueError(
            f"Unsupported document format: {suffix}. Supported: {', '.join(cls.SUPPORTED_EXTENSIONS)}"
        )

    @classmethod
    def clean_prose(cls, text: str) -> str:
        """Cleans extracted text, collapses whitespaces, removes tables and page noise."""
        text = re.sub(r"[\r\t\f]", " ", text)
        # Collapse multiple spaces
        text = re.sub(r" +", " ", text)
        # Remove standalone page numbers or headers
        lines = [line.strip() for line in text.splitlines() if line.strip()]
        cleaned_lines = []
        for line in lines:
            if re.match(r"^Page \d+( of \d+)?$", line, flags=re.IGNORECASE) or line.isdigit():
                continue
            cleaned_lines.append(line)
        return " ".join(cleaned_lines)

    @classmethod
    def slice_into_scenes(
        cls,
        raw_text: str,
        document_title: Optional[str] = "Document Overview",
        target_words_per_scene: int = 60,
        max_scenes: int = 50
    ) -> DocumentParseResult:
        """
        Decomposes narrative text into pedagogical scenes bounded by natural sentence breaks.
        Target: ~50-80 words (20-40 seconds per scene).
        """
        clean_text = cls.clean_prose(raw_text)
        if not clean_text:
            return DocumentParseResult(
                document_title=document_title or "Untitled",
                total_scenes=0,
                total_words=0,
                scenes=[]
            )

        # Split into sentences using regex boundary
        sentence_end = re.compile(r"(?<=[.!?])\s+")
        sentences = [s.strip() for s in sentence_end.split(clean_text) if s.strip()]

        scenes: List[ParsedDocumentScene] = []
        current_chunk: List[str] = []
        current_word_count = 0
        scene_counter = 1

        for sentence in sentences:
            sentence_words = len(sentence.split())
            if current_word_count + sentence_words > target_words_per_scene and current_chunk:
                # Seal current scene
                scene_text = " ".join(current_chunk)
                duration = max(round((current_word_count / 150.0) * 60.0, 1), 3.0)
                scenes.append(
                    ParsedDocumentScene(
                        scene_id=scene_counter,
                        title=f"Scene {scene_counter}: {current_chunk[0][:30]}...",
                        narration=scene_text,
                        word_count=current_word_count,
                        estimated_duration_sec=duration
                    )
                )
                scene_counter += 1
                if scene_counter > max_scenes:
                    break
                current_chunk = [sentence]
                current_word_count = sentence_words
            else:
                current_chunk.append(sentence)
                current_word_count += sentence_words

        # Append trailing chunk
        if current_chunk and scene_counter <= max_scenes:
            scene_text = " ".join(current_chunk)
            duration = max(round((current_word_count / 150.0) * 60.0, 1), 3.0)
            scenes.append(
                ParsedDocumentScene(
                    scene_id=scene_counter,
                    title=f"Scene {scene_counter}: {current_chunk[0][:30]}...",
                    narration=scene_text,
                    word_count=current_word_count,
                    estimated_duration_sec=duration
                )
            )

        total_words = sum(sc.word_count for sc in scenes)
        return DocumentParseResult(
            document_title=document_title or "Document Overview",
            total_scenes=len(scenes),
            total_words=total_words,
            scenes=scenes
        )

    @classmethod
    def parse_file(cls, file_path: Path, target_words_per_scene: int = 60, max_scenes: int = 50) -> DocumentParseResult:
        """Extracts text from file and returns decomposed DocumentParseResult."""
        raw_text = cls.extract_text(file_path)
        doc_title = file_path.stem.replace("_", " ").replace("-", " ").title()
        return cls.slice_into_scenes(
            raw_text=raw_text,
            document_title=doc_title,
            target_words_per_scene=target_words_per_scene,
            max_scenes=max_scenes
        )
