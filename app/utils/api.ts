const getApiBase = () => {
  if (process.env.NEXT_PUBLIC_API_URL) {
    return process.env.NEXT_PUBLIC_API_URL;
  }
  if (typeof window !== "undefined") {
    return `${window.location.origin}/api`;
  }
  return "http://localhost:8000/api";
};

export const API_BASE = getApiBase();

export interface AuditLog {
  id: string;
  contract_id: string;
  agent_name: string;
  action: string;
  timestamp: string;
  details: any;
}

export interface ExtractedClause {
  id: string;
  contract_id: string;
  clause_type: string;
  section_header: string;
  clause_text: string;
  page_number: number;
  risk_level: string; // High, Medium, Low, None
  risk_score: number;
  risk_explanation: string;
  confidence_score?: number;
  confidence_explanation?: string;
  suggested_wording: string;
  negotiation_points: string;
  created_at: string;
}

export interface Contract {
  id: string;
  title: string;
  filename: string;
  filepath: string;
  status: string; // uploaded, parsing, indexing, analyzing, review_required, completed, failed
  risk_score: number | null;
  review_feedback: string | null;
  final_report: any | null;
  created_at: string;
  updated_at: string;
}

export interface ContractDetail extends Contract {
  clauses: ExtractedClause[];
  audit_logs: AuditLog[];
}

export async function fetchContracts(): Promise<Contract[]> {
  const res = await fetch(`${API_BASE}/contracts/`);
  if (!res.ok) throw new Error("Failed to fetch contract inventory");
  return res.json();
}

export async function fetchContractDetail(id: string): Promise<ContractDetail> {
  const res = await fetch(`${API_BASE}/contracts/${id}`);
  if (!res.ok) throw new Error("Failed to load contract details");
  return res.json();
}

export async function uploadContractFile(file: File): Promise<Contract> {
  const formData = new FormData();
  formData.append("file", file);
  
  const res = await fetch(`${API_BASE}/contracts/upload`, {
    method: "POST",
    body: formData,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to upload file");
  }
  return res.json();
}

export async function submitHumanReview(
  id: string,
  approved: boolean,
  feedback?: string,
  editedClauses?: any[]
): Promise<ContractDetail> {
  const res = await fetch(`${API_BASE}/contracts/${id}/approve`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      approved,
      feedback: feedback || null,
      edited_clauses: editedClauses || null
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to submit review validation");
  }
  return res.json();
}

export async function deleteContract(id: string): Promise<void> {
  const res = await fetch(`${API_BASE}/contracts/${id}`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error("Failed to delete contract");
}

export function getReportDownloadUrl(id: string): string {
  return `${API_BASE}/contracts/${id}/report`;
}
