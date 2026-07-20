"use client";

import React, { useState, useEffect, useCallback } from "react";
import styles from "./page.module.css";
import {
  fetchContracts,
  fetchContractDetail,
  uploadContractFile,
  submitHumanReview,
  deleteContract,
  getReportDownloadUrl,
  Contract,
  ContractDetail,
  ExtractedClause
} from "./utils/api";

export default function Home() {
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ContractDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [activeClauseIdx, setActiveClauseIdx] = useState<number>(0);
  
  // Drag & drop state
  const [isDragOver, setIsDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  
  // Interactive editing states
  const [editedClauses, setEditedClauses] = useState<ExtractedClause[]>([]);
  const [feedbackText, setFeedbackText] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);

  // Tab state for the workspace drawer
  const [activeWorkspaceTab, setActiveWorkspaceTab] = useState<"analysis" | "context">("analysis");

  // Load contract list
  const loadContracts = useCallback(async () => {
    try {
      const data = await fetchContracts();
      setContracts(data);
    } catch (err) {
      console.error("Failed to load contracts list:", err);
    }
  }, []);

  useEffect(() => {
    loadContracts();
  }, [loadContracts]);

  // Handle detailed contract fetch
  const selectContract = useCallback(async (id: string) => {
    setSelectedId(id);
    setLoadingDetail(true);
    setFeedbackText("");
    try {
      const data = await fetchContractDetail(id);
      setDetail(data);
      setEditedClauses(data.clauses || []);
      setActiveClauseIdx(0);
      setActiveWorkspaceTab("analysis");
    } catch (err) {
      console.error("Failed to load contract details:", err);
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  // Poll contract if active status is working
  useEffect(() => {
    if (!selectedId || !detail) return;
    
    // Statuses that require active polling
    const activeStatuses = ["uploaded", "parsing", "indexing", "analyzing"];
    if (!activeStatuses.includes(detail.status)) return;
    
    const interval = setInterval(async () => {
      try {
        const data = await fetchContractDetail(selectedId);
        setDetail(data);
        if (data.clauses) {
          setEditedClauses(data.clauses);
        }
        if (!activeStatuses.includes(data.status)) {
          clearInterval(interval);
          loadContracts(); // Refresh sidebar states
        }
      } catch (err) {
        console.error("Poll details error:", err);
      }
    }, 2000);
    
    return () => clearInterval(interval);
  }, [selectedId, detail, loadContracts]);

  // Drag & drop handlers
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = () => {
    setIsDragOver(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const file = e.dataTransfer.files[0];
      await handleUpload(file);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      await handleUpload(e.target.files[0]);
    }
  };

  const handleUpload = async (file: File) => {
    setUploading(true);
    try {
      const newContract = await uploadContractFile(file);
      await loadContracts();
      selectContract(newContract.id);
    } catch (err: any) {
      alert(err.message || "File upload failed.");
    } finally {
      setUploading(false);
    }
  };

  // Edit fields handlers
  const updateClauseField = (idx: number, field: keyof ExtractedClause, value: any) => {
    setEditedClauses(prev => {
      const update = [...prev];
      update[idx] = { ...update[idx], [field]: value };
      return update;
    });
  };

  // Submit Approval
  const handleApprove = async () => {
    if (!selectedId || submittingReview) return;
    setSubmittingReview(true);
    try {
      const data = await submitHumanReview(selectedId, true, undefined, editedClauses);
      setDetail(data);
      loadContracts();
      alert("Contract review successfully approved and saved!");
    } catch (err: any) {
      alert(err.message || "Approval failed");
    } finally {
      setSubmittingReview(false);
    }
  };

  // Submit Corrections / Re-analysis
  const handleRequestCorrections = async () => {
    if (!selectedId || !feedbackText || submittingReview) return;
    setSubmittingReview(true);
    try {
      const data = await submitHumanReview(selectedId, false, feedbackText);
      setDetail(data);
      loadContracts();
      setFeedbackText("");
      alert("Feedback submitted. The review is being processed.");
    } catch (err: any) {
      alert(err.message || "Feedback submission failed");
    } finally {
      setSubmittingReview(false);
    }
  };

  // Delete handler
  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm("Are you sure you want to delete this contract? This will permanently delete the contract and all its review results.")) return;
    try {
      await deleteContract(id);
      if (selectedId === id) {
        setSelectedId(null);
        setDetail(null);
      }
      loadContracts();
    } catch (err) {
      alert("Failed to delete the contract.");
    }
  };

  // Status mapping UI helper
  const getStatusText = (status: string) => {
    switch (status) {
      case "uploaded": return "Uploaded";
      case "parsing": return "Reading Contract";
      case "indexing": return "Analyzing Structure";
      case "analyzing": return "Analyzing Clauses";
      case "review_required": return "Needs Review";
      case "completed": return "Review Completed";
      case "failed": return "Failed";
      default: return status;
    }
  };

  // Real-time Pipeline Progress Builder
  const getPipelineSteps = (status: string, auditLogs: any[] = []) => {
    const actions = auditLogs.map(l => l.action);
    const steps = [
      {
        id: "upload",
        name: "Upload & Register",
        description: "Establishing schema and creating workspace db entry",
        status: status !== "failed" ? "completed" : "failed"
      },
      {
        id: "parsing",
        name: "Document Parsing",
        description: "Running pdfplumber/docx to isolate raw text and titles",
        status: actions.includes("parsing_completed") 
          ? "completed" 
          : actions.includes("parsing_started") || status === "parsing"
            ? "active" 
            : "pending"
      },
      {
        id: "chunking",
        name: "Smart Chunking",
        description: "Breaking headers and text layout into semantic segments",
        status: actions.includes("chunking_completed")
          ? "completed"
          : actions.includes("chunking_started") || status === "indexing"
            ? "active"
            : "pending"
      },
      {
        id: "embedding",
        name: "Embedding Generation",
        description: "Converting chunk texts into token vector dense weights",
        status: actions.includes("vector_storage_started") || actions.includes("vector_storage_completed")
          ? "completed"
          : actions.includes("embedding_started")
            ? "active"
            : "pending"
      },
      {
        id: "vector_store",
        name: "Vector Store Sync",
        description: "Indexed and stored in hybrid Qdrant collections",
        status: actions.includes("vector_storage_completed")
          ? "completed"
          : actions.includes("vector_storage_started")
            ? "active"
            : "pending"
      },
      {
        id: "retrieval",
        name: "Semantic Retrieval",
        description: "Retrieving candidate paragraphs via similarity scores",
        status: actions.includes("extracted_clauses")
          ? "completed"
          : actions.includes("semantic_retrieval_started")
            ? "active"
            : "pending"
      },
      {
        id: "langgraph",
        name: "Multi-Agent Graph",
        description: "Collaboration of Extractor, Analyst and Negotiator",
        status: ["review_required", "completed"].includes(status) || actions.includes("negotiated_fallbacks")
          ? "completed"
          : status === "analyzing" || actions.includes("workflow_started")
            ? "active"
            : "pending"
      },
      {
        id: "report",
        name: "Final Report Compile",
        description: "Establishing negotiation playbook & executive summary",
        status: status === "completed" 
          ? "completed" 
          : status === "review_required"
            ? "active"
            : "pending"
      }
    ];

    return steps;
  };

  // Agent Node Status Mapping
  const getGraphNodes = (status: string, auditLogs: any[] = []) => {
    const actions = auditLogs.map(l => l.action);
    const getStatus = (node: string) => {
      if (status === "failed") return "failed";
      switch (node) {
        case "DocumentExtractor":
          if (actions.includes("extracted_clauses")) return "completed";
          if (actions.includes("workflow_started")) return "active";
          return "pending";
        case "RiskAnalysisAgent":
          if (actions.includes("analyzed_risks")) return "completed";
          if (actions.includes("extracted_clauses") || actions.includes("workflow_started") && !actions.includes("analyzed_risks")) {
            // If extractor is done but analyst isn't
            return actions.includes("extracted_clauses") ? "active" : "pending";
          }
          return "pending";
        case "NegotiationAgent":
          if (actions.includes("negotiated_fallbacks")) return "completed";
          if (actions.includes("analyzed_risks")) return "active";
          return "pending";
        case "HumanApprovalGate":
          if (status === "completed") return "completed";
          if (status === "review_required" || actions.includes("negotiated_fallbacks")) return "active";
          return "pending";
        case "ReportGenerator":
          if (status === "completed") return "completed";
          return "pending";
        default:
          return "pending";
      }
    };

    return [
      { id: "extractor", name: "Document Extractor Agent", status: getStatus("DocumentExtractor"), details: "Categorizes and segments" },
      { id: "analyst", name: "Risk Assessment Analyst", status: getStatus("RiskAnalysisAgent"), details: "Grades severity & confidence" },
      { id: "negotiator", name: "Procurement Negotiator", status: getStatus("NegotiationAgent"), details: "Drafts fallback compromise terms" },
      { id: "human", name: "Human Approval Gate", status: getStatus("HumanApprovalGate"), details: "Interactive reviews & adjustments" },
      { id: "generator", name: "Report Creator Agent", status: getStatus("ReportGenerator"), details: "Finalized agreement playbook assembly" }
    ];
  };

  // Filter retrieved chunks for the selected clause
  const getRelevantCitations = () => {
    if (!detail || !editedClauses[activeClauseIdx]) return [];
    const activeClause = editedClauses[activeClauseIdx];
    const retrieved = detail.final_report?.retrieved_chunks || [];
    return retrieved.filter((chunk: any) => 
      chunk.clause_type?.toLowerCase() === activeClause.clause_type?.toLowerCase()
    );
  };

  const getAccuracyColor = (score: number) => {
    if (score >= 0.85) return "#10b981"; // Emerald
    if (score >= 0.70) return "#f59e0b"; // Amber
    return "#ef4444"; // Red
  };

  return (
    <div className={styles.container}>
      {/* Sidebar Contract Catalog */}
      <div className={styles.sidebar}>
        <div className={styles.sidebarHeader}>
          <div className={styles.logoIcon}>C</div>
          <div className={styles.logoText}>Contract Auditor</div>
        </div>
        
        <button 
          className={styles.uploadButton}
          onClick={() => { setSelectedId(null); setDetail(null); }}
        >
          <span>➕</span> Upload New Contract
        </button>

        <div className={styles.contractList}>
          {contracts.map(c => {
            const isActive = selectedId === c.id;
            return (
              <div
                key={c.id}
                className={`${styles.contractItem} ${isActive ? styles.contractItemActive : ""}`}
                onClick={() => selectContract(c.id)}
              >
                <div className={styles.contractItemTitle}>{c.title}</div>
                <div className={styles.contractItemMeta}>
                  <span className={`badge status-${c.status.replace("_", "-")}`}>
                    {getStatusText(c.status)}
                  </span>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    {c.risk_score !== null && (
                      <span className={styles.contractScoreBadge}>
                        {c.risk_score.toFixed(1)}/10
                      </span>
                    )}
                    <span 
                      style={{ cursor: "pointer", color: "#f87171", zIndex: 10, padding: "2px" }}
                      onClick={(e) => handleDelete(c.id, e)}
                    >
                      🗑️
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Main workspace */}
      <div className={styles.mainContent}>
        {!selectedId || !detail ? (
          /* Empty / Upload View */
          <div className={styles.uploadZoneWrapper}>
            <div 
              className={`${styles.uploadZone} ${isDragOver ? styles.uploadZoneHovered : ""}`}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onClick={() => document.getElementById("filePicker")?.click()}
            >
              <div className={styles.uploadIcon}>
                {uploading ? (
                  <div style={{ animation: "spin 1s linear infinite" }}>🔄</div>
                ) : "📥"}
              </div>
              <h3>Drag & Drop Contract File Here</h3>
              <p>Supports legal agreements in <strong>PDF</strong> and <strong>DOCX</strong> formats</p>
              <button className={styles.btnSecondary} type="button">Or Browse Files</button>
              <input
                id="filePicker"
                className={styles.fileInput}
                type="file"
                accept=".pdf,.docx"
                onChange={handleFileChange}
              />
            </div>
          </div>
        ) : (
          /* Contract Details Workspace */
          <>
            {/* Top Toolbar */}
            <div className={styles.topBar}>
              <div className={styles.topBarInfo}>
                <h1>{detail.title}</h1>
                <p>Source file: {detail.filename} | Uploaded {new Date(detail.created_at).toLocaleDateString()}</p>
              </div>
              
              <div className={styles.topBarActions}>
                {detail.status === "completed" && (
                  <a 
                    href={getReportDownloadUrl(detail.id)}
                    target="_blank"
                    rel="noreferrer"
                    className={styles.btnSecondary}
                  >
                    📥 Download Playbook Report (HTML)
                  </a>
                )}
                <button 
                  className={styles.btnDanger}
                  onClick={(e) => handleDelete(detail.id, e as any)}
                >
                  🗑️ Delete Contract
                </button>
              </div>
            </div>

            {/* If actively processing in background */}
            {["uploaded", "parsing", "indexing", "analyzing"].includes(detail.status) ? (
              <div style={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                padding: "40px",
                backgroundColor: "#f8fafc"
              }}>
                <div style={{
                  width: "100%",
                  maxWidth: "480px",
                  backgroundColor: "#ffffff",
                  borderRadius: "16px",
                  padding: "48px 40px",
                  boxShadow: "var(--shadow-md)",
                  textAlign: "center",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: "28px",
                  border: "1px solid var(--border-color)"
                }}>
                  {/* Premium Spinner */}
                  <div className={styles.spinner}></div>
                  
                  <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                    <h3 style={{ fontSize: "20px", fontWeight: "700", color: "#0f172a", letterSpacing: "-0.5px" }}>
                      {detail.status === "uploaded" 
                        ? "Uploading contract..." 
                        : (detail.status === "parsing" || detail.status === "indexing")
                          ? "Analyzing contract..." 
                          : "Preparing results..."}
                    </h3>
                    <p style={{ fontSize: "14px", color: "#64748b", lineHeight: "1.6" }}>
                      {detail.status === "uploaded"
                        ? "We are importing your document and preparing it for review."
                        : (detail.status === "parsing" || detail.status === "indexing")
                          ? "We are verifying the structure and reading each section."
                          : "We are auditing clauses, assessing risk levels, and generating review suggestions."}
                    </p>
                  </div>

                  {/* Elegant progressive loader bar */}
                  <div style={{ width: "100%", height: "6px", backgroundColor: "#e2e8f0", borderRadius: "3px", overflow: "hidden" }}>
                    <div style={{
                      height: "100%",
                      width: detail.status === "uploaded" 
                        ? "25%" 
                        : (detail.status === "parsing" || detail.status === "indexing")
                          ? "60%" 
                          : "80%",
                      backgroundColor: "var(--primary)",
                      borderRadius: "3px",
                      transition: "width 0.8s cubic-bezier(0.4, 0, 0.2, 1)"
                    }} />
                  </div>
                </div>
              </div>
            ) : detail.status === "completed" ? (
              /* Playbook Dashboard (Completed Report view) */
              <div style={{ flex: 1, overflowY: "auto", padding: "30px", backgroundColor: "#f8fafc" }} className="fade-in">
                <div className={styles.playbookGrid}>
                  
                  {/* Stats Grid */}
                  <div className={styles.statsRow}>
                    <div className={styles.statCard}>
                      <span className={styles.statCardNumber} style={{ color: "var(--primary)" }}>
                        {detail.risk_score?.toFixed(1) || "0.0"}
                      </span>
                      <span className={styles.statCardLabel}>Overall Risk Score</span>
                    </div>

                    <div className={styles.statCard}>
                      <span className={styles.statCardNumber} style={{ color: "var(--risk-high-text)" }}>
                        {detail.final_report?.risk_matrix?.High || 0}
                      </span>
                      <span className={styles.statCardLabel}>High Risk Concerns</span>
                    </div>

                    <div className={styles.statCard}>
                      <span className={styles.statCardNumber} style={{ color: "var(--risk-med-text)" }}>
                        {detail.final_report?.risk_matrix?.Medium || 0}
                      </span>
                      <span className={styles.statCardLabel}>Medium Risk Concerns</span>
                    </div>

                    <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", border: "1px solid var(--border-color)", padding: "16px", borderRadius: "8px", backgroundColor: "#fff" }}>
                      <span style={{ fontSize: "11px", fontWeight: "700", textTransform: "uppercase", color: "#64748b" }}>Scan Accuracy</span>
                      <div style={{ display: "flex", alignItems: "baseline", gap: "6px", marginTop: "4px" }}>
                        <span style={{ fontSize: "24px", fontWeight: "800", color: getAccuracyColor(detail.final_report?.confidence_score || 0.9) }}>
                          {((detail.final_report?.confidence_score || 0.95) * 100).toFixed(0)}%
                        </span>
                      </div>
                      <div style={{ width: "100%", height: "6px", backgroundColor: "#e2e8f0", borderRadius: "3px", marginTop: "6px", overflow: "hidden" }}>
                        <div style={{
                          height: "100%",
                          width: `${((detail.final_report?.confidence_score || 0.95) * 100).toFixed(0)}%`,
                          backgroundColor: getAccuracyColor(detail.final_report?.confidence_score || 0.9)
                        }} />
                      </div>
                    </div>
                  </div>

                  {/* Summary Card */}
                  <div className={styles.summarySection}>
                    <h3 style={{ borderBottom: "1px solid var(--border-color)", paddingBottom: "10px", margin: "0 0 10px 0" }}>Executive Review Summary</h3>
                    <p style={{ whiteSpace: "pre-wrap" }}>{detail.final_report?.executive_summary}</p>
                  </div>

                  {/* Complete Playbook Table */}
                  <div className={styles.summarySection}>
                    <h3>Clause Review Summary</h3>
                    <div style={{ overflowX: "auto" }}>
                      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>
                        <thead>
                          <tr style={{ background: "#f8fafc", borderBottom: "1px solid var(--border-color)", textAlign: "left" }}>
                             <th style={{ padding: "12px" }}>Clause Section</th>
                             <th style={{ padding: "12px" }}>Supporting Contract Text</th>
                             <th style={{ padding: "12px" }}>Risk Severity</th>
                             <th style={{ padding: "12px" }}>Why this matters & Suggested Changes</th>
                          </tr>
                        </thead>
                        <tbody>
                          {detail.final_report?.analyzed_clauses?.map((cl: any, idx: number) => {
                            const riskClass = cl.risk_level === "High" ? "high" : cl.risk_level === "Medium" ? "medium" : "low";
                            return (
                              <tr key={idx} style={{ borderBottom: "1px solid var(--border-color)", verticalAlign: "top" }}>
                                <td style={{ padding: "12px", fontWeight: "bold" }}>
                                  {cl.clause_type}<br/>
                                  <span style={{ fontSize: "10px", color: "var(--text-muted)" }}>{cl.section_header}</span>
                                </td>
                                <td style={{ padding: "12px", maxHeight: "150px", maxWidth: "300px", overflow: "hidden", textOverflow: "ellipsis" }}>
                                  <div style={{ fontFamily: "monospace", padding: "6px", background: "#f1f5f9", borderRadius: "4px", fontSize: "11px", whiteSpace: "pre-wrap", maxHeight: "110px", overflowY: "auto" }}>
                                    {cl.clause_text}
                                  </div>
                                  <div style={{ fontSize: "10px", color: "#64748b", marginTop: "4px" }}>
                                    📖 Found on page <strong>{cl.page_number || 1}</strong>
                                  </div>
                                </td>
                                <td style={{ padding: "12px" }}>
                                  <span className={`badge ${riskClass}`}>{cl.risk_level}</span>
                                  <div style={{ fontSize: "11px", color: "#475569", marginTop: "6px" }}>
                                    Risk Score: {cl.risk_score}/10
                                  </div>
                                </td>
                                <td style={{ padding: "12px" }}>
                                  <div style={{ marginBottom: "8px" }}>
                                    <strong>Why this matters:</strong> {cl.risk_explanation}
                                  </div>
                                  <div style={{ padding: "8px", background: "#f0fff4", borderLeft: "3px solid #38a169", fontSize: "12px", marginTop: "8px" }}>
                                    <strong>Suggested Wording Change:</strong> {cl.suggested_wording}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Supporting Contract Sections Panel */}
                  {detail.final_report?.retrieved_chunks && detail.final_report.retrieved_chunks.length > 0 && (
                    <div className={styles.summarySection}>
                      <h3 style={{ display: "flex", alignItems: "center", gap: "8px", margin: 0 }}>
                        🔍 Supporting Contract Sections
                      </h3>
                      <p style={{ color: "#64748b", fontSize: "13px", margin: "4px 0 12px 0" }}>
                        The specific contract sections referenced and analyzed during this review.
                      </p>
                      
                      <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                        {detail.final_report.retrieved_chunks.map((citation: any, idx: number) => (
                          <div key={idx} style={{ padding: "14px", backgroundColor: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "8px", fontSize: "13px" }}>
                            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px", fontSize: "11px", color: "#475569", fontWeight: "700" }}>
                              <span>Clause Type: <span style={{ color: "#4f46e5" }}>{citation.clause_type}</span></span>
                              <span>Page: {citation.page_number || "N/A"} | Reference Section: {citation.clause_number ?? "N/A"}</span>
                            </div>
                            <div style={{ fontStyle: "italic", color: "#334155", backgroundColor: "#fff", padding: "10px", borderLeft: "3px solid #cbd5e1", whiteSpace: "pre-wrap" }}>
                              "{citation.snippet || citation.clause_text || citation.text || citation.clause_snippet}"
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                </div>
              </div>
            ) : (
              /* Review Workspace (Needs Approval state) */
              <div className={styles.workspace} style={{ backgroundColor: "#f8fafc" }}>
                {/* Panel A: Clause Browser */}
                <div className={`${styles.panel} ${styles.panelA}`} style={{ borderRight: "1px solid #e2e8f0", backgroundColor: "#fff" }}>
                  <div className={styles.panelHeader} style={{ backgroundColor: "#fff" }}>
                    <span>Clause Review ({editedClauses.length})</span>
                  </div>
                  <div className={styles.panelScroll}>
                    <div className={styles.clauseList}>
                      {editedClauses.map((c, idx) => {
                        const isActive = activeClauseIdx === idx;
                        const riskClass = c.risk_level?.toLowerCase() || "none";
                        return (
                          <div
                            key={c.id || idx}
                            className={`${styles.clauseItem} ${isActive ? styles.clauseItemActive : ""}`}
                            onClick={() => {
                              setActiveClauseIdx(idx);
                              setActiveWorkspaceTab("analysis");
                            }}
                            style={{ position: "relative" }}
                          >
                            <div className={styles.clauseHeaderRow}>
                              <div className={styles.clauseItemType}>{c.clause_type}</div>
                              <span className={`badge ${riskClass}`}>{c.risk_level}</span>
                            </div>
                            <div className={styles.clauseItemSection}>{c.section_header || "Unnamed Section"}</div>
                            <div className={styles.clauseItemSnippet}>{c.clause_text}</div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Panel B: Deep Risk Analysis Review */}
                <div className={`${styles.panel} ${styles.panelB}`} style={{ flex: 1, display: "flex", flexDirection: "column", borderRight: "1px solid #e2e8f0" }}>
                  
                  {/* Tabs header */}
                  <div style={{ display: "flex", borderBottom: "1px solid #e2e8f0", backgroundColor: "#fff", padding: "0 10px" }}>
                    <button
                      onClick={() => setActiveWorkspaceTab("analysis")}
                      style={{
                        padding: "14px 20px",
                        fontSize: "13px",
                        fontWeight: "700",
                        border: "none",
                        background: "none",
                        cursor: "pointer",
                        borderBottom: activeWorkspaceTab === "analysis" ? "3px solid #4f46e5" : "3px solid transparent",
                        color: activeWorkspaceTab === "analysis" ? "#4f46e5" : "#64748b"
                      }}
                    >
                      ⚖️ Risk Assessment
                    </button>
                    <button
                      onClick={() => setActiveWorkspaceTab("context")}
                      style={{
                        padding: "14px 20px",
                        fontSize: "13px",
                        fontWeight: "700",
                        border: "none",
                        background: "none",
                        cursor: "pointer",
                        borderBottom: activeWorkspaceTab === "context" ? "3px solid #4f46e5" : "3px solid transparent",
                        color: activeWorkspaceTab === "context" ? "#4f46e5" : "#64748b",
                        display: "flex",
                        alignItems: "center",
                        gap: "6px"
                      }}
                    >
                      📖 Supporting Contract Text
                      <span style={{ fontSize: "10px", backgroundColor: "#e2e8f0", padding: "2px 6px", borderRadius: "10px", fontWeight: "600", color: "#475569" }}>
                        {getRelevantCitations().length}
                      </span>
                    </button>
                  </div>

                  <div className={styles.panelScroll} style={{ flex: 1, backgroundColor: "#fff" }}>
                    {editedClauses[activeClauseIdx] ? (
                      activeWorkspaceTab === "analysis" ? (
                        <div className={styles.clauseDetailCard} style={{ border: "none", boxShadow: "none", padding: 0 }}>
                          
                          <div>
                            <span className={styles.detailQuoteLabel}>Original Clause Text</span>
                            <div className={styles.detailQuote}>
                              {editedClauses[activeClauseIdx].clause_text}
                            </div>
                          </div>

                          {/* Interactive Risk Slider and Dropdowns */}
                          <div>
                            <label className={styles.formLabel}>Risk Score</label>
                            <div className={styles.sliderRow}>
                              <input
                                type="range"
                                min="0"
                                max="10"
                                step="0.5"
                                value={editedClauses[activeClauseIdx].risk_score || 0}
                                onChange={(e) => updateClauseField(activeClauseIdx, "risk_score", parseFloat(e.target.value))}
                                className={styles.rangeSlider}
                              />
                              <span className={styles.scoreIndicator}>
                                {(editedClauses[activeClauseIdx].risk_score || 0).toFixed(1)}/10
                              </span>
                            </div>
                          </div>

                          <div>
                            <label className={styles.formLabel}>Risk Level</label>
                            <select
                              value={editedClauses[activeClauseIdx].risk_level || "None"}
                              onChange={(e) => updateClauseField(activeClauseIdx, "risk_level", e.target.value)}
                              className={styles.formSelect}
                            >
                              <option value="High">🔴 High Risk</option>
                              <option value="Medium">🟡 Medium Risk</option>
                              <option value="Low">🔵 Low Risk</option>
                              <option value="None">⚪ No Risk</option>
                            </select>
                          </div>

                          <div>
                            <label className={styles.formLabel}>Why this matters (editable)</label>
                            <textarea
                              rows={5}
                              value={editedClauses[activeClauseIdx].risk_explanation || ""}
                              onChange={(e) => updateClauseField(activeClauseIdx, "risk_explanation", e.target.value)}
                              className={styles.textArea}
                            />
                          </div>

                          {/* Show citations page context */}
                          <div style={{ fontSize: "12px", color: "var(--text-muted)", borderTop: "1px dashed #e2e8f0", paddingTop: "12px" }}>
                            📖 Found on page <strong>{editedClauses[activeClauseIdx].page_number || 1}</strong>.
                          </div>

                        </div>
                      ) : (
                        /* Retrieved citations view drawer */
                        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                          <div style={{ padding: "14px", backgroundColor: "#fffef0", border: "1px solid #fef08a", borderRadius: "8px" }}>
                            <strong style={{ fontSize: "13px", color: "#854d0e" }}>Supporting Context</strong>
                            <p style={{ margin: "2px 0 0 0", fontSize: "12px", color: "#854d0e", lineHeight: 1.4 }}>
                              Below is the contract passage analyzed for this clause.
                            </p>
                          </div>

                          {getRelevantCitations().length === 0 ? (
                            <div style={{ textAlign: "center", color: "#94a3b8", padding: "40px 20px" }}>
                              No supporting text found for this clause.
                            </div>
                          ) : (
                            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                              {getRelevantCitations().map((citation: any, idx: number) => (
                                <div key={idx} style={{ padding: "14px", backgroundColor: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "8px" }}>
                                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px", fontSize: "11px", color: "#64748b" }}>
                                    <strong style={{ textTransform: "uppercase" }}>Excerpt #{idx + 1}</strong>
                                    <span>Page {citation.page_number || "N/A"} | Section Reference: {citation.clause_number ?? "N/A"}</span>
                                  </div>
                                  <div style={{ fontStyle: "italic", fontSize: "13px", color: "#334155", backgroundColor: "#fff", padding: "10px", borderLeft: "3px solid #cbd5e1" }}>
                                    "{citation.snippet || citation.clause_text || citation.text || citation.clause_snippet}"
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )
                    ) : (
                      <div style={{ textAlign: "center", color: "var(--text-muted)", padding: "40px" }}>
                        Select a clause on the sidebar to review severity indicators.
                      </div>
                    )}
                  </div>
                </div>

                {/* Panel C: Playbook & Human Approval Gate */}
                <div className={`${styles.panel} ${styles.panelC}`} style={{ width: "380px", backgroundColor: "#fff" }}>
                  <div className={styles.panelHeader} style={{ backgroundColor: "#fff" }}>
                    <span>Suggested Changes</span>
                  </div>
                  <div className={styles.panelScroll}>
                    
                    {/* Fallback editing box linked to active clause */}
                    {editedClauses[activeClauseIdx] && (
                      <div className={styles.clauseDetailCard} style={{ marginBottom: "20px", border: "none", boxShadow: "none", padding: 0 }}>
                        <div>
                          <label className={styles.formLabel}>Suggested Text Change</label>
                          <textarea
                            rows={5}
                            value={editedClauses[activeClauseIdx].suggested_wording || ""}
                            onChange={(e) => updateClauseField(activeClauseIdx, "suggested_wording", e.target.value)}
                            className={styles.textArea}
                            placeholder="Wording proposal..."
                          />
                        </div>
                        <div>
                          <label className={styles.formLabel}>Strategic talking points</label>
                          <textarea
                            rows={4}
                            value={editedClauses[activeClauseIdx].negotiation_points || ""}
                            onChange={(e) => updateClauseField(activeClauseIdx, "negotiation_points", e.target.value)}
                            className={styles.textArea}
                            placeholder="Strategic arguments..."
                          />
                        </div>
                      </div>
                    )}

                    {/* Missing Protections Cards */}
                    {detail.final_report?.missing_protections?.length > 0 && (
                      <div className={styles.clauseDetailCard} style={{ marginBottom: "20px", border: "none", boxShadow: "none", padding: 0 }}>
                        <span className={styles.detailQuoteLabel}>⚠️ Missing Protections</span>
                        <div className={styles.missingGrid}>
                          {detail.final_report?.missing_protections.map((mp: any, index: number) => (
                            <div key={index} className={`${styles.missingItem} ${styles["missing" + mp.importance]}`}>
                              <div className={styles.missingHeader}>
                                <strong>{mp.clause_type}</strong>
                                <span className={styles.badge} style={{ padding: "2px 6px" }}>{mp.importance}</span>
                              </div>
                              <p>{mp.suggestion}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Human Approval Action Card */}
                    <div className={styles.reviewSection} style={{ border: "1px solid #e2e8f0" }}>
                      <h3>Actions</h3>
                      <button 
                        className={styles.btnPrimary} 
                        onClick={handleApprove}
                        disabled={submittingReview}
                      >
                        {submittingReview ? "Processing..." : "✓ Approve and Save"}
                      </button>
                      
                      <div style={{ borderTop: "1px dashed var(--border-color)", padding: "10px 0 0 0" }}>
                        <label className={styles.formLabel}>Ask for adjustments</label>
                        <textarea
                          placeholder="Describe any adjustments needed (e.g., 'Make the liability limits more favorable for us')..."
                          value={feedbackText}
                          onChange={(e) => setFeedbackText(e.target.value)}
                          rows={3}
                          className={styles.textArea}
                          style={{ marginBottom: "10px" }}
                        />
                        <button
                          className={styles.btnReject}
                          onClick={handleRequestCorrections}
                          disabled={!feedbackText || submittingReview}
                        >
                          🔄 Review Again
                        </button>
                      </div>
                    </div>

                  </div>
                </div>

              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
