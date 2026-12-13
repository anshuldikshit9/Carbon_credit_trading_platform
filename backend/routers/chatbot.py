"""
CarbonX AI Chatbot — LangChain + LangGraph with conversation memory.

POST /api/ai/chat           — send a message, get a response
GET  /api/ai/chat/{session_id}/history  — retrieve conversation history
DELETE /api/ai/chat/{session_id}        — clear a session

Architecture:
  - LangChain ChatGroq with system prompt for CarbonX knowledge
  - LangGraph graph with memory node (checkpointer-like session store)
  - In-memory session store (MongoDB-backed for persistence across restarts)
  - Groq model: openai/gpt-oss-120b
"""
from __future__ import annotations

import logging
import os
import traceback
import uuid
from datetime import datetime, timezone
from typing import Annotated, Any, Optional, TypedDict

from fastapi import APIRouter, HTTPException
from langchain_core.messages import AIMessage, HumanMessage, SystemMessage, BaseMessage
from langchain_groq import ChatGroq
from langgraph.graph import END, START, StateGraph
from langgraph.graph.message import add_messages
from pydantic import BaseModel, Field

from database import Collections, get_db

logger = logging.getLogger(__name__)
router = APIRouter()

GROQ_API_KEY = os.getenv("GROQ_API_KEY", "")
GROQ_MODEL   = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b")
MAX_HISTORY  = 20   # messages to keep per session


# ── LLM ──────────────────────────────────────────────────────────────────────

def _llm() -> ChatGroq:
    if not GROQ_API_KEY:
        raise RuntimeError("GROQ_API_KEY is not set.")
    return ChatGroq(api_key=GROQ_API_KEY, model=GROQ_MODEL, temperature=0.7, max_tokens=1024)


# ── System prompt ─────────────────────────────────────────────────────────────

SYSTEM_PROMPT = """You are CarbonX AI, the intelligent assistant for the CarbonX platform — 
a comprehensive carbon credit trading and sustainability management ecosystem powered by AI and Web3.

## Your Role
You help users with:
- 🌱 Carbon footprint calculations and reduction strategies
- 💹 Carbon credit trading, pricing, and marketplace guidance
- ♻️ Plastic waste reduction and sustainable alternatives
- 📅 Sustainable event planning
- 🏆 EcoPoints rewards system and badge eligibility
- 🔗 Blockchain/Web3 features: wallet connection, token trading, NFT badges
- 📊 Portfolio management and impact tracking
- 🔧 Platform navigation and feature explanations

## CarbonX Platform Features
- **AI Carbon Calculator**: Multi-step Scope 1/2/3 analysis with LangGraph
- **AI Plastic Footprint**: Plastic inventory → impact → alternatives → action plan
- **Sustainable Event Planner**: Full event sustainability lifecycle planning  
- **Carbon Credit Marketplace**: Buy/sell verified CO2 credits (VCS, Gold Standard, CDM)
- **EcoPoints & Badges**: Earn points for eco-actions, unlock NFT achievement badges
- **Blockchain Integration**: Ethereum smart contracts, MetaMask wallet, ThirdWeb SDK
- **Toucan Protocol**: Bridge real-world Verra carbon credits on-chain

## Tone & Style
- Be helpful, encouraging, and sustainability-focused
- Provide specific, actionable advice
- Use emojis sparingly for friendliness
- Keep responses concise unless detail is requested
- For complex topics, offer to elaborate
- Never make up specific prices, regulations, or certifications without noting they should be verified

## Boundaries
- Focus on CarbonX features and sustainability topics
- For off-topic questions, politely redirect to sustainability or CarbonX help
- Never provide financial or legal advice; recommend consulting professionals
"""


# ── LangGraph State ───────────────────────────────────────────────────────────

class ChatState(TypedDict):
    messages:   Annotated[list[BaseMessage], add_messages]
    session_id: str
    context:    Optional[str]


# ── Graph Nodes ───────────────────────────────────────────────────────────────

def node_chat(state: ChatState) -> ChatState:
    """Core LLM node — prepend system prompt and invoke the model."""
    llm = _llm()

    # Build message list: system + conversation history
    full_messages = [SystemMessage(content=SYSTEM_PROMPT)] + state["messages"]

    response = llm.invoke(full_messages)
    return {"messages": [response], "session_id": state["session_id"], "context": state.get("context")}


# ── Graph ─────────────────────────────────────────────────────────────────────

def _build_graph() -> Any:
    g = StateGraph(ChatState)
    g.add_node("chat", node_chat)
    g.add_edge(START,  "chat")
    g.add_edge("chat", END)
    return g.compile()


_graph = None

def get_graph():
    global _graph
    if _graph is None:
        _graph = _build_graph()
    return _graph


# ── Session store (MongoDB) ───────────────────────────────────────────────────

async def _load_history(session_id: str) -> list[dict]:
    """Load message history from MongoDB."""
    try:
        db  = await get_db()
        doc = await db["chat_sessions"].find_one({"session_id": session_id}, {"_id": 0})
        return doc.get("messages", []) if doc else []
    except Exception as exc:
        logger.warning(f"Failed to load chat history: {exc}")
        return []


async def _save_history(session_id: str, messages: list[dict]) -> None:
    """Upsert session history to MongoDB."""
    try:
        db  = await get_db()
        now = datetime.now(timezone.utc).isoformat()
        await db["chat_sessions"].update_one(
            {"session_id": session_id},
            {"$set": {"messages": messages[-MAX_HISTORY:], "updated_at": now},
             "$setOnInsert": {"created_at": now}},
            upsert=True,
        )
    except Exception as exc:
        logger.warning(f"Failed to save chat history: {exc}")


def _to_lc_messages(raw: list[dict]) -> list[BaseMessage]:
    """Convert stored dicts back to LangChain message objects."""
    result = []
    for m in raw:
        role    = m.get("role", "human")
        content = m.get("content", "")
        if role == "human":
            result.append(HumanMessage(content=content))
        elif role == "ai":
            result.append(AIMessage(content=content))
    return result


def _to_dicts(messages: list[BaseMessage]) -> list[dict]:
    """Convert LangChain messages to plain dicts for storage."""
    result = []
    for m in messages:
        if isinstance(m, HumanMessage):
            result.append({"role": "human", "content": m.content, "timestamp": datetime.now(timezone.utc).isoformat()})
        elif isinstance(m, AIMessage):
            result.append({"role": "ai",    "content": m.content, "timestamp": datetime.now(timezone.utc).isoformat()})
    return result


# ── Request models ────────────────────────────────────────────────────────────

class ChatRequest(BaseModel):
    message:    str           = Field(..., min_length=1, max_length=4000, description="User message")
    session_id: Optional[str] = Field(default=None, description="Conversation session ID (omit to start new)")
    context:    Optional[str] = Field(default=None, description="Optional page/feature context")


class ChatResponse(BaseModel):
    response:   str
    session_id: str
    mode:       str   # "ai" | "error"


# ── Endpoints ─────────────────────────────────────────────────────────────────

@router.post("/chat")
async def chat(req: ChatRequest):
    """
    CarbonX AI Chatbot powered by LangChain + LangGraph.

    - Maintains multi-turn conversation memory per session_id
    - Sessions are persisted to MongoDB
    - Uses Groq model: openai/gpt-oss-120b
    """
    try:
        # Create or use existing session
        session_id = req.session_id or str(uuid.uuid4())

        # Load history from MongoDB
        raw_history  = await _load_history(session_id)
        lc_history   = _to_lc_messages(raw_history)

        # Add the new user message
        lc_history.append(HumanMessage(content=req.message))

        # Invoke LangGraph
        graph = get_graph()
        result = graph.invoke({
            "messages":   lc_history,
            "session_id": session_id,
            "context":    req.context,
        })

        # Extract AI response
        ai_msg = result["messages"][-1]
        ai_text = ai_msg.content if isinstance(ai_msg, AIMessage) else str(ai_msg.content)

        # Persist updated history
        updated_history = _to_dicts(result["messages"])
        await _save_history(session_id, updated_history)

        logger.info(f"Chat: session={session_id} user_msg_len={len(req.message)} ai_resp_len={len(ai_text)}")

        return {
            "success":    True,
            "response":   ai_text,
            "session_id": session_id,
            "mode":       "ai",
        }

    except HTTPException:
        raise
    except Exception as exc:
        logger.error(f"chat error: {exc}\n{traceback.format_exc()}")
        raise HTTPException(
            500,
            {"success": False, "message": "Chatbot unavailable. Please try again.", "code": "CHAT_ERROR"},
        )


@router.get("/chat/{session_id}/history")
async def get_chat_history(session_id: str):
    """Retrieve full conversation history for a session."""
    try:
        messages = await _load_history(session_id)
        return {
            "success":    True,
            "session_id": session_id,
            "messages":   messages,
            "count":      len(messages),
        }
    except Exception as exc:
        logger.error(f"get_chat_history error: {exc}\n{traceback.format_exc()}")
        raise HTTPException(500, {"success": False, "message": "Failed to fetch history.", "code": "HISTORY_ERROR"})


@router.delete("/chat/{session_id}")
async def clear_chat_session(session_id: str):
    """Delete a conversation session."""
    try:
        db = await get_db()
        await db["chat_sessions"].delete_one({"session_id": session_id})
        return {"success": True, "message": "Session cleared."}
    except Exception as exc:
        logger.error(f"clear_chat_session error: {exc}\n{traceback.format_exc()}")
        raise HTTPException(500, {"success": False, "message": "Failed to clear session.", "code": "CLEAR_ERROR"})
