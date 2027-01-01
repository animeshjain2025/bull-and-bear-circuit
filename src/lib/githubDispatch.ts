// Starts the "Update prices" GitHub workflow on demand from the browser.
// Needs a fine-grained personal access token limited to this repo (Actions: read & write), kept in this browser only.

export const REPO = 'animeshjain2025/bull-and-bear-circuit'
export const WORKFLOW_FILE = 'prices.yml'
export const WORKFLOW_PAGE = `https://github.com/${REPO}/actions/workflows/${WORKFLOW_FILE}`
export const TOKEN_PAGE = 'https://github.com/settings/personal-access-tokens/new'
const KEY = 'bbc-github-token'

export const getToken = (): string | null => {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

export const setToken = (token: string | null): void => {
  try {
    if (token) localStorage.setItem(KEY, token.trim())
    else localStorage.removeItem(KEY)
  } catch {
    /* storage unavailable */
  }
}

export interface DispatchResult {
  ok: boolean
  message?: string
  needsToken?: boolean
}

export const RESEARCH_WORKFLOW_PAGE = `https://github.com/${REPO}/actions/workflows/research.yml`

export const triggerPriceUpdate = (): Promise<DispatchResult> => triggerWorkflow(WORKFLOW_FILE)

/** Starts a workflow_dispatch workflow on main, optionally with inputs (e.g. { symbol: 'TCS' }). */
export async function triggerWorkflow(file: string, inputs?: Record<string, string>): Promise<DispatchResult> {
  const token = getToken()
  if (!token) return { ok: false, needsToken: true, message: 'Add a GitHub token first.' }
  try {
    const res = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/${file}/dispatches`, {
      method: 'POST',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(inputs ? { ref: 'main', inputs } : { ref: 'main' }),
    })
    if (res.status === 204) return { ok: true }
    if (res.status === 401) return { ok: false, needsToken: true, message: 'GitHub rejected the token (expired or wrong). Add a new one.' }
    if (res.status === 403 || res.status === 404)
      return {
        ok: false,
        needsToken: true,
        message: 'The token cannot start this workflow. It needs access to this repository with Actions: Read and write.',
      }
    return { ok: false, message: `GitHub returned an unexpected response (${res.status}).` }
  } catch {
    return {
      ok: false,
      message: "Couldn't reach GitHub's API from this network (it may be blocked). Use the link to run the job on GitHub instead.",
    }
  }
}
