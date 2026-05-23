// ============================================================
// src/middlewares/auth.middleware.ts — Validação JWT Supabase
// ============================================================
import { Request, Response, NextFunction } from 'express'
import { supabase } from '../config/supabase'

export interface AuthRequest extends Request {
  user?: {
    id:              string
    email:           string
    role:            'admin' | 'promotor' | 'cliente'
    organization_id: string
    full_name:       string
  }
}

export async function authMiddleware(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  const authHeader = req.headers.authorization
  if (!authHeader?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Token não fornecido.' })
  }

  const token = authHeader.slice(7)

  try {
    // Valida o JWT com o Supabase
    const { data: { user }, error } = await supabase.auth.getUser(token)
    if (error || !user) {
      return res.status(401).json({ error: 'Token inválido ou expirado.' })
    }

    // Busca o perfil completo (role, organization_id, etc)
    const { data: profile, error: profileError } = await supabase
      .from('users')
      .select('id, email, role, organization_id, full_name, is_active')
      .eq('id', user.id)
      .single()

    if (profileError || !profile) {
      return res.status(401).json({ error: 'Perfil não encontrado.' })
    }

    if (!profile.is_active) {
      return res.status(403).json({ error: 'Conta desativada.' })
    }

    req.user = profile
    next()
  } catch {
    return res.status(401).json({ error: 'Falha na autenticação.' })
  }
}

// Middleware de autorização por role
export function requireRole(...roles: Array<'admin' | 'promotor' | 'cliente'>) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ error: 'Não autenticado.' })
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: `Acesso negado. Requer: ${roles.join(' ou ')}.` })
    }
    next()
  }
}
