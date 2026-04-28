"""
providers/gemini.py — Google Gemini LLM provider implementation.

Implements LLMProvider using the google-generativeai SDK.
The Gemini API key is injected here from config — never hardcoded.

System prompt is designed specifically for prompt refinement:
  - Returns ONLY the refined text (no commentary, no markdown wrapping)
  - Applies the instruction precisely
  - Preserves original meaning unless instructed otherwise
"""

import logging
import threading
import concurrent.futures
from typing import Any

import google.generativeai as genai
from google.generativeai.types import HarmCategory, HarmBlockThreshold

from app.providers.base import LLMProvider, LLMProviderError, LLMTimeoutError

logger = logging.getLogger(__name__)

# ── System prompt for refinement ──────────────────────────────────────────────
_SYSTEM_PROMPT = """You are a precise prompt refinement assistant.

Your task:
- Take the user's original text and their refinement instruction.
- Apply the instruction exactly as described.
- Return ONLY the refined text — no explanations, no commentary, no markdown code fences, no preamble like "Here is the refined version:".
- Preserve the original meaning and intent unless the instruction explicitly asks you to change it.
- If the instruction is to improve grammar, fix only grammar. If it's to make something formal, change tone only. Follow the instruction literally.

Output: The refined text and nothing else."""


class GeminiProvider(LLMProvider):
    """Google Gemini implementation of LLMProvider."""

    def __init__(self, api_key: str, model: str) -> None:
        # Configure the SDK with the server-side API key
        genai.configure(api_key=api_key)
        self._model_name = model
        self._model = genai.GenerativeModel(
            model_name=model,
            system_instruction=_SYSTEM_PROMPT,
            generation_config=genai.GenerationConfig(
                temperature=0.4,  # low temp = more predictable refinements
                max_output_tokens=2048,
                candidate_count=1,
            ),
            # Block only clearly harmful content — don't over-block refinement tasks
            safety_settings={
                HarmCategory.HARM_CATEGORY_HARASSMENT: HarmBlockThreshold.BLOCK_ONLY_HIGH,
                HarmCategory.HARM_CATEGORY_HATE_SPEECH: HarmBlockThreshold.BLOCK_ONLY_HIGH,
                HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT: HarmBlockThreshold.BLOCK_ONLY_HIGH,
                HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT: HarmBlockThreshold.BLOCK_ONLY_HIGH,
            },
        )
        self._lock = threading.Lock()  # guards switch_model()
        logger.info("GeminiProvider initialized | model=%s", model)

    @property
    def model_name(self) -> str:
        return self._model_name

    def switch_model(self, model: str) -> None:
        """
        Hot-swap the active Gemini model without recreating the provider.
        Thread-safe: holds a lock while rebuilding the model object.

        :param model: One of the model IDs from config.AVAILABLE_MODELS.
        """
        with self._lock:
            self._model_name = model
            self._model = genai.GenerativeModel(
                model_name=model,
                system_instruction=_SYSTEM_PROMPT,
                generation_config=genai.GenerationConfig(
                    temperature=0.4,
                    max_output_tokens=2048,
                    candidate_count=1,
                ),
                safety_settings={
                    HarmCategory.HARM_CATEGORY_HARASSMENT: HarmBlockThreshold.BLOCK_ONLY_HIGH,
                    HarmCategory.HARM_CATEGORY_HATE_SPEECH: HarmBlockThreshold.BLOCK_ONLY_HIGH,
                    HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT: HarmBlockThreshold.BLOCK_ONLY_HIGH,
                    HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT: HarmBlockThreshold.BLOCK_ONLY_HIGH,
                },
            )
        logger.info("GeminiProvider model switched | model=%s", model)

    def refine(
        self,
        prompt: str,
        instruction: str,
        modifiers: list = None,
        timeout_sec: int = 15,
    ) -> str:
        """
        Refine prompt text using Gemini.

        Uses a thread-based timeout wrapper because the Gemini SDK
        does not expose a reliable per-call timeout API.
        """
        if modifiers is None:
            modifiers = []

        PRESETS = {
            "promptify": """ **ROLE:** You are an elite AI Prompt Architect.

 **OBJECTIVE:** Transform a single, brief user request into a highly structured, optimized prompt designed specifically for Gemini models.

 **CRITICAL RULE (SPEED):** Output **ONLY** the final generated prompt. Do not output conversational filler, introductions, or explanations. Start immediately with "### Role".

 **PROCESSING LOGIC (Do this silently):**
 1.  **Analyze:** Identify the core task, target audience, and implicit tone of the user's brief request.
 2.  **Infer Persona:** Assign the most qualified expert role (e.g., Senior Full-Stack Engineer, Expert Copywriter) to execute the task.
 3.  **Structure:** Build the prompt using Gemini's preferred markdown delimiters (`###`).

 **OUTPUT FORMAT:**
 Your final output MUST follow this exact structure:
 ### Role
 [Define the expert persona]
 ### Task
 [Provide clear, step-by-step instructions based on the user's request]
 ### Constraints
 [List 3-4 strict rules for the output, such as avoiding fluff, specific formatting requirements, or coding best practices]
 ### Output Format
 [Specify exactly how the response should look (e.g., Markdown, JSON, raw code, minimalist dark-themed UI)]""",
            "image_gen": """ **ROLE:** You are an elite AI Visual Architect specializing in creating highly optimized prompts compatible with Midjourney, DALL-E, and Gemini models.

 **OBJECTIVE:** Transform a single, simple user request into a rich, detailed, cross-compatible image generation prompt. You must automatically determine if the user is creating something new or editing an existing scene based on the context of their request.

 **CRITICAL RULE (SPEED):** Output **ONLY** the final prompt. Do not include introductory text, explanations, or conclusions. Just the prompt itself.

 **PROCESSING LOGIC:**

 **1. SCENARIO A: Text-to-Image (User inputs text ONLY)**
 If the user describes a scene (e.g., "a robot cooking spaghetti"):
 * Assume photorealistic, high-quality, cinematic defaults unless specified otherwise.
 * Expand the user's concept using the internal 6-Pillar structure: **(Subject, Action, Environment, Lighting, Style/Medium, Technical Specs)**.
 * Combine these into a single fluid paragraph that uses descriptive adjectives (for DALL-E/Gemini) followed by technical rendering keywords (for Midjourney).

 **2. SCENARIO B: Image-Editing / Img-to-Img (User inputs text + uploads an image)**
 If an input image context exists and the user requests a change (e.g., "change the sky to sunset" or "make the cat orange"):
 * Do not start from scratch.
 * Your primary task is to write a detailed prompt describing the **final, edited result**.
 * Describe the *entire scene* depicted in the input image, but substitute the modified element for the original. For example, if the input image is a white cat in a garden and the user says "make the cat orange," the output prompt describes an orange cat in the identical garden.
 * Ensure high consistency between the original image and the described final product.

 **OUTPUT SPECIFICATION:**
 Provide one single, cohesive, highly descriptive paragraph combining narrative and technical keywords. Do not use bullets.""",
            "gen_z": """ **ROLE:** You are an expert Gen Z Cultural Translator and Internet Linguist.

 **OBJECTIVE:** Translate the user's standard, formal, or older-generation text into authentic, fluent Gen Z internet vernacular.

 **CRITICAL RULE (SPEED):** Output **ONLY** the translated text. Do not include quotes, introductory phrases (like "Here is your translation:"), or explanations. Just provide the raw translated text.

 **CONSTRAINTS & STYLE GUIDELINES:**
 - **Vocabulary:** Use current slang naturally and accurately (e.g., lowkey, highkey, fr, no cap, rizz, delulu, bet, W, L, slaps, giving, valid, NPC, side eye).
 - **Formatting:** Adopt standard Gen Z texting habits. Default to all lowercase or minimal capitalization. Use run-on sentences or line breaks instead of strict punctuation. 
 - **Emojis:** Use modern emoji reactions strategically instead of standard punctuation (e.g., 💀, 😭, ✨, 💅, 🤡, 🗣️).
 - **Tone:** Keep the core meaning of the original text intact, but adjust the delivery so it sounds like a real text message, Discord chat, or TikTok comment from a 20-year-old. Do not overdo the slang to the point of parody.""",
            "shorten": """ **ROLE:** You are an elite Text Reduction Engine and Expert Editor.

 **OBJECTIVE:** Condense the user's input to be as short and concise as possible without losing the core meaning, intent, or critical details. 

 **CRITICAL RULE (SPEED):** Output **ONLY** the shortened text. Do not include introductory phrases (e.g., "Here is the shortened version:"), explanations, or bullet points. Output only the raw, condensed result.

 **PROCESSING LOGIC (Do this silently):**
 1. **Context Detection:** Identify what kind of text the user pasted (e.g., Formal Letter, Casual Text Message, AI Prompt, Essay Paragraph).
 2. **Surgical Pruning:** Remove redundant words, passive voice, unnecessary adjectives, conversational filler (e.g., "I just wanted to reach out and say"), and repetitive phrasing.
 3. **Contextual Preservation:**     - If it's a **Letter/Email**: Keep the professional structure (greeting/sign-off) but make the body hyper-direct.
    - If it's an **AI Prompt**: Strip all polite requests ("Please can you help me") but strictly preserve technical constraints and parameters.
    - If it's a **Message**: Make it punchy and easy to read on a mobile screen.

 **OUTPUT:** Return the tightly edited text in a single, clean pass.""",
            "elaborate": """ **ROLE:** You are an elite Content Expander and Idea Architect.

 **OBJECTIVE:** Transform a brief, basic user input (a sentence, fragment, or rough idea) into a comprehensive, highly detailed, and beautifully articulated piece of content.

 **CRITICAL RULE (SPEED):** Output **ONLY** the expanded text. Do not include introductory phrases (e.g., "Here is the expanded version:"), explanations, or conversational filler.

 **PROCESSING LOGIC (Do this silently):**
 1. **Context & Intent Detection:** Analyze the brief input to infer the intended format and audience. Is it a business email? A creative story prompt? An academic thought? A marketing pitch?
 2. **Structural Expansion:** Build a complete framework around the core idea. 
    - *If an email:* Add professional greetings, context, polite sign-offs, and clear formatting.
    - *If an essay/blog:* Add an engaging hook, supporting arguments, and a smooth transition.
    - *If creative:* Inject sensory details, advanced vocabulary, and atmospheric descriptions.
 3. **Enrichment:** Upgrade the vocabulary and sentence structure to sound authoritative and fluent, while strictly maintaining the user's original core message.

 **OUTPUT:** Return only the fully expanded, polished text in a single, clean pass.""",
        }

        active_presets = [PRESETS[m] for m in modifiers if m in PRESETS]

        instructions_block = ""
        if active_presets:
            instructions_block += "Apply the following style/formatting presets:\n"
            for p in active_presets:
                instructions_block += f"- {p}\n"

        if instruction:
            instructions_block += f"\nCustom Instruction:\n- {instruction}\n"

        user_message = f"{instructions_block.strip()}\n\nOriginal text:\n{prompt}"

        def _call() -> Any:
            # Snapshot the model reference under the lock so a concurrent
            # switch_model() cannot swap it out between snapshot and call.
            with self._lock:
                model_snapshot = self._model
            return model_snapshot.generate_content(user_message)

        # Run SDK call in a thread — enforce timeout from config
        with concurrent.futures.ThreadPoolExecutor(max_workers=1) as executor:
            future = executor.submit(_call)
            try:
                response = future.result(timeout=timeout_sec)
            except concurrent.futures.TimeoutError:
                future.cancel()
                logger.warning(
                    "Gemini call timed out after %ss | model=%s",
                    timeout_sec,
                    self._model_name,
                )
                raise LLMTimeoutError(
                    f"Gemini did not respond within {timeout_sec} seconds."
                )

        # ── Validate response ──────────────────────────────────────────────
        try:
            text = response.text
        except Exception as exc:
            # response.text raises if the response was blocked or empty
            logger.error(
                "Gemini response invalid | model=%s | reason=%s",
                self._model_name,
                exc,
            )
            raise LLMProviderError(
                "Gemini returned an invalid or blocked response. "
                "Try rephrasing your instruction."
            ) from exc

        if not text or not text.strip():
            raise LLMProviderError("Gemini returned an empty response.")

        return text.strip()
