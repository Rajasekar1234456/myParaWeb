import api from '../config/api'
import { authService } from './auth.service'
import { guestAuthService } from './guestAuth.service'

const NGROK = { 'ngrok-skip-browser-warning': 'true' }

function buildHeaders(): Record<string, string> {
  const headers: Record<string, string> = { ...NGROK }

  const isAuthenticated = authService.isAuthenticated()
  const guestUser = guestAuthService.getGuestUser()
  const isGuest = !!guestUser?.is_guest

  // Priority 1: Bearer for registered users
  if (isAuthenticated) {
    const token = authService.getToken()
    if (token && authService.validateToken()) {
      headers['Authorization'] = `Bearer ${token}`
    }
  }
  // Priority 2: Guest headers
  else if (isGuest && guestUser) {
    const guestHeaders = guestAuthService.getGuestHeaders()
    if (guestHeaders['X-Guest-Email']) {
      headers['X-Guest-Email'] = guestHeaders['X-Guest-Email']
    }
  }

  return headers
}

export interface Project {
  project_id: string
  name: string
  description?: string | null
  user_id: string
  session_count: number
  created_at: string
  updated_at: string
  is_deleted: boolean
  sessions?: SessionSummary[]
}

export interface SessionSummary {
  session_id: string
  first_query?: string
  last_query?: string
  last_activity?: string
  chat_count: number
}

export interface CreateProjectRequest {
  name: string
  description?: string
}

export interface UpdateProjectRequest {
  name?: string
  description?: string
}

export interface AddSessionToProjectRequest {
  session_id: string
  project_id: string
}

export interface RemoveSessionFromProjectRequest {
  session_id: string
}

class ProjectService {
  /**
   * Create a new project
   */
  async createProject(data: CreateProjectRequest): Promise<Project> {
    try {
      const response = await api.post('/api/v1/projects/projects', data, {
        headers: buildHeaders()
      })
      return response.data
    } catch (error: any) {
      console.error('Error creating project:', error)
      throw new Error(error?.response?.data?.detail || 'Failed to create project')
    }
  }

  /**
   * List all projects for the current user
   */
  async listProjects(includeDeleted: boolean = false, includeSessions: boolean = false): Promise<Project[]> {
    try {
      const response = await api.get('/api/v1/projects/projects', {
        params: {
          include_deleted: includeDeleted,
          include_sessions: includeSessions
        },
        headers: buildHeaders()
      })
      return response.data || []
    } catch (error: any) {
      console.error('Error listing projects:', error)
      throw new Error(error?.response?.data?.detail || 'Failed to list projects')
    }
  }

  /**
   * Get a specific project by ID
   */
  async getProject(projectId: string): Promise<Project> {
    try {
      const response = await api.get(`/api/v1/projects/projects/${projectId}`, {
        headers: buildHeaders()
      })
      return response.data
    } catch (error: any) {
      console.error('Error getting project:', error)
      throw new Error(error?.response?.data?.detail || 'Failed to get project')
    }
  }

  /**
   * Update a project
   */
  async updateProject(projectId: string, updates: UpdateProjectRequest): Promise<Project> {
    try {
      const response = await api.put(`/api/v1/projects/projects/${projectId}`, updates, {
        headers: buildHeaders()
      })
      return response.data
    } catch (error: any) {
      console.error('Error updating project:', error)
      throw new Error(error?.response?.data?.detail || 'Failed to update project')
    }
  }

  /**
   * Delete a project
   */
  async deleteProject(projectId: string, deleteSessions: boolean = false): Promise<{ success: boolean; message: string }> {
    try {
      const response = await api.delete(`/api/v1/projects/projects/${projectId}`, {
        data: { delete_sessions: deleteSessions },
        headers: buildHeaders()
      })
      return response.data
    } catch (error: any) {
      console.error('Error deleting project:', error)
      throw new Error(error?.response?.data?.detail || 'Failed to delete project')
    }
  }

  /**
   * Add a session to a project (Move operation)
   * - If sourceProjectId provided: Contextual move (removes only from source)
   * - If sourceProjectId not provided: Full move (removes from all other projects)
   */
  async addSessionToProject(sessionId: string, projectId: string, sourceProjectId?: string): Promise<{ success: boolean; message: string; already_exists?: boolean; moved_from?: string }> {
    try {
      const response = await api.post('/api/v1/projects/projects/add-session', {
        session_id: sessionId,
        project_id: projectId,
        source_project_id: sourceProjectId
      }, {
        headers: buildHeaders()
      })
      return response.data
    } catch (error: any) {
      console.error('Error adding session to project:', error)
      throw new Error(error?.response?.data?.detail || 'Failed to add session to project')
    }
  }

  /**
   * Remove a session from a project
   */
  async removeSessionFromProject(sessionId: string, projectId: string): Promise<{ success: boolean; message: string; still_in_projects?: boolean; remaining_project_count?: number }> {
    try {
      const response = await api.post('/api/v1/projects/projects/remove-session', {
        session_id: sessionId,
        project_id: projectId
      }, {
        headers: buildHeaders()
      })
      return response.data
    } catch (error: any) {
      console.error('Error removing session from project:', error)
      throw new Error(error?.response?.data?.detail || 'Failed to remove session from project')
    }
  }

  /**
   * Copy a session to a project (allows session in multiple folders)
   */
  async copySessionToProject(sessionId: string, projectId: string): Promise<{ success: boolean; message: string; already_exists: boolean }> {
    try {
      const response = await api.post('/api/v1/projects/projects/copy-session', {
        session_id: sessionId,
        project_id: projectId
      }, {
        headers: buildHeaders()
      })
      return response.data
    } catch (error: any) {
      console.error('Error copying session to project:', error)
      throw new Error(error?.response?.data?.detail || 'Failed to copy session to project')
    }
  }
}

export const projectService = new ProjectService()

