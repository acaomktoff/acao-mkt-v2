// ============================================================
// src/middlewares/error.middleware.ts — Handler global de erros
// ============================================================
import { Request, Response, NextFunction } from 'express'
import { ZodError } from 'zod'
import { logger } from '../utils/logger'

export class AppError extends Error {
  constructor(
    public message: string,
    public statusCode: number = 400,
    public code?: string
  ) {
    super(message)
    this.name = 'AppError'
  }
}

export function errorHandler(
  err:  Error,
  req:  Request,
  res:  Response,
  _next: NextFunction
) {
  // Erro de validação Zod
  if (err instanceof ZodError) {
    const issues = err.issues.map(i => ({ field: i.path.join('.'), message: i.message }))
    return res.status(422).json({
      error:  'Dados inválidos.',
      issues,
    })
  }

  // Erro de aplicação (esperado)
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      error: err.message,
      code:  err.code,
    })
  }

  // Erro inesperado — loga e retorna genérico
  logger.error('Erro não tratado', {
    message: err.message,
    stack:   err.stack,
    path:    req.path,
    method:  req.method,
  })

  return res.status(500).json({ error: 'Erro interno do servidor.' })
}
