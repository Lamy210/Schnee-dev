// Local, deterministic adapter capability negotiation.
// Pure input validation and selection only; no execution, network, or file I/O.

export interface CapabilityRequest {
  requiredFeatures: string[];
  optionalFeatures?: string[];
  adapterKind?: string;
}

export interface AdapterCapabilityManifest {
  id: string;
  kind: string;
  version: string;
  available: boolean;
  features: string[];
  limitations?: string[];
}

export interface CandidateEvaluation {
  adapterId: string;
  eligible: boolean;
  selected: boolean;
  missingRequired: string[];
  missingOptional: string[];
  matchedOptional: string[];
  rejectedReason: string | null;
}

export interface CapabilityNegotiationResult {
  status: 'selected' | 'unavailable';
  selected: AdapterCapabilityManifest | null;
  candidates: CandidateEvaluation[];
  reasons: string[];
}

const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/;
const FEATURE_RE = /^[A-Za-z][A-Za-z0-9._-]*$/;
const KIND_RE = /^[a-z][a-z0-9._-]*$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`${label} は空でない文字列が必要です`);
  }
  return value;
}

function featureList(value: unknown, label: string, allowEmpty: boolean): string[] {
  if (!Array.isArray(value)) throw new Error(`${label} は文字列配列が必要です`);
  if (!allowEmpty && value.length === 0) throw new Error(`${label} は1件以上必要です`);
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string' || !FEATURE_RE.test(item)) {
      throw new Error(`${label} に不正な機能名があります: ${String(item)}`);
    }
    if (seen.has(item)) throw new Error(`${label} に重複した機能名があります: ${item}`);
    seen.add(item);
    result.push(item);
  }
  return result;
}

function validateRequest(raw: unknown): Required<Pick<CapabilityRequest, 'requiredFeatures' | 'optionalFeatures'>> & Pick<CapabilityRequest, 'adapterKind'> {
  if (!isObject(raw)) throw new Error('request はオブジェクトが必要です');
  const requiredFeatures = featureList(raw.requiredFeatures, 'request.requiredFeatures', false);
  const optionalFeatures = raw.optionalFeatures === undefined
    ? []
    : featureList(raw.optionalFeatures, 'request.optionalFeatures', true);
  const overlap = optionalFeatures.find((feature) => requiredFeatures.includes(feature));
  if (overlap) throw new Error(`requiredFeatures と optionalFeatures が重複しています: ${overlap}`);
  let adapterKind: string | undefined;
  if (raw.adapterKind !== undefined) {
    adapterKind = nonEmptyString(raw.adapterKind, 'request.adapterKind');
    if (!KIND_RE.test(adapterKind)) throw new Error('request.adapterKind の形式が不正です');
  }
  return { requiredFeatures, optionalFeatures, adapterKind };
}

function validateManifest(raw: unknown, index: number): AdapterCapabilityManifest {
  if (!isObject(raw)) throw new Error(`adapters[${index}] はオブジェクトが必要です`);
  const id = nonEmptyString(raw.id, `adapters[${index}].id`);
  if (!ID_RE.test(id)) throw new Error(`adapters[${index}].id の形式が不正です`);
  const kind = nonEmptyString(raw.kind, `adapters[${index}].kind`);
  if (!KIND_RE.test(kind)) throw new Error(`adapters[${index}].kind の形式が不正です`);
  const version = nonEmptyString(raw.version, `adapters[${index}].version`);
  if (typeof raw.available !== 'boolean') throw new Error(`adapters[${index}].available は真偽値が必要です`);
  const features = featureList(raw.features, `adapters[${index}].features`, true);
  let limitations: string[] | undefined;
  if (raw.limitations !== undefined) {
    if (!Array.isArray(raw.limitations) || raw.limitations.some((item) => typeof item !== 'string' || item.trim().length === 0)) {
      throw new Error(`adapters[${index}].limitations は空でない文字列配列が必要です`);
    }
    limitations = raw.limitations as string[];
  }
  const manifest: AdapterCapabilityManifest = { id, kind, version, available: raw.available, features };
  if (limitations !== undefined) manifest.limitations = limitations;
  return manifest;
}

export function negotiateCapabilities(
  requestInput: CapabilityRequest,
  manifestsInput: AdapterCapabilityManifest[],
): CapabilityNegotiationResult {
  const request = validateRequest(requestInput);
  if (!Array.isArray(manifestsInput)) throw new Error('adapters は配列が必要です');
  const manifests = manifestsInput.map((item, index) => validateManifest(item, index));
  const ids = new Set<string>();
  for (const manifest of manifests) {
    if (ids.has(manifest.id)) throw new Error(`adapter id が重複しています: ${manifest.id}`);
    ids.add(manifest.id);
  }

  const evaluations: CandidateEvaluation[] = manifests.map((manifest) => {
    const missingRequired = request.requiredFeatures.filter((feature) => !manifest.features.includes(feature));
    const matchedOptional = request.optionalFeatures.filter((feature) => manifest.features.includes(feature));
    const missingOptional = request.optionalFeatures.filter((feature) => !manifest.features.includes(feature));
    let rejectedReason: string | null = null;
    if (request.adapterKind !== undefined && manifest.kind !== request.adapterKind) {
      rejectedReason = 'adapter-kind-mismatch';
    } else if (!manifest.available) {
      rejectedReason = 'adapter-unavailable';
    } else if (missingRequired.length > 0) {
      rejectedReason = 'missing-required-features';
    }
    return {
      adapterId: manifest.id,
      eligible: rejectedReason === null,
      selected: false,
      missingRequired,
      missingOptional,
      matchedOptional,
      rejectedReason,
    };
  });

  const eligible = evaluations
    .map((evaluation, index) => ({ evaluation, manifest: manifests[index], index }))
    .filter((item) => item.evaluation.eligible)
    .sort((a, b) => b.evaluation.matchedOptional.length - a.evaluation.matchedOptional.length || a.index - b.index);

  if (eligible.length === 0) {
    const rejectionReasons = [...new Set(evaluations.map((item) => item.rejectedReason).filter((value): value is string => value !== null))];
    return {
      status: 'unavailable',
      selected: null,
      candidates: evaluations,
      reasons: ['no-eligible-adapter', ...rejectionReasons],
    };
  }

  const best = eligible[0];
  best.evaluation.selected = true;
  return {
    status: 'selected',
    selected: best.manifest,
    candidates: evaluations,
    reasons: [],
  };
}

export function parseNegotiationInput(raw: unknown): { request: CapabilityRequest; adapters: AdapterCapabilityManifest[] } {
  if (!isObject(raw)) throw new Error('入力JSONはオブジェクトが必要です');
  if (!isObject(raw.request)) throw new Error('request が必要です');
  if (!Array.isArray(raw.adapters)) throw new Error('adapters 配列が必要です');
  return {
    request: raw.request as unknown as CapabilityRequest,
    adapters: raw.adapters as unknown as AdapterCapabilityManifest[],
  };
}
