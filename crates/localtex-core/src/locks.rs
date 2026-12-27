//! Gerenciador de locks por bloco (`.tex`) e por arquivo (`.bib`/`.sty`)
//! com expiração automática após 3 minutos de inatividade.

use std::collections::HashMap;
use std::time::{Duration, Instant};
use serde::Serialize;

/// TTL padrão: 3 minutos (180 segundos) de inatividade.
pub const DEFAULT_LOCK_TTL: Duration = Duration::from_secs(180);

/// Alvo de um lock no workspace.
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum LockTarget {
    /// Lock em nível de parágrafo/bloco para arquivos `.tex`.
    TexBlock {
        file_path: String,
        block_id: String,
    },
    /// Lock em nível de arquivo inteiro para `.bib` e `.sty`.
    File { file_path: String },
}

/// Metadados de um lock ativo.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LockInfo {
    pub owner: String,
    pub last_activity: Instant,
}

/// Erros possíveis nas operações de lock.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum LockError {
    /// O alvo já está bloqueado por outro agente/dono.
    AlreadyLocked { owner: String },
    /// O alvo não está bloqueado (ou o lock já expirou por inatividade).
    NotLocked,
    /// O alvo está bloqueado, mas pertence a outro dono.
    NotOwner { owner: String },
}

pub struct LockManager {
    ttl: Duration,
    locks: HashMap<LockTarget, LockInfo>,
}

impl LockManager {
    pub fn new(ttl: Duration) -> Self {
        Self {
            ttl,
            locks: HashMap::new(),
        }
    }

    pub fn with_default_ttl() -> Self {
        Self::new(DEFAULT_LOCK_TTL)
    }

    /// Helper pronto: retorna `true` se o lock já passou do tempo de inatividade (`ttl`).
    fn is_expired(&self, info: &LockInfo, now: Instant) -> bool {
        now.saturating_duration_since(info.last_activity) >= self.ttl
    }

    /// Solicita lock sobre `target` para `owner` no instante `now`.
    ///
    /// Regras:
    /// - Se já existe lock **não expirado** de **outro** `owner` -> `Err(LockError::AlreadyLocked { owner })`.
    /// - Se já existe lock do **mesmo** `owner` (ou se o anterior já expirou) -> grava/renova `last_activity = now` e retorna `Ok(())`.
    pub fn acquire(
        &mut self,
        target: LockTarget,
        owner: &str,
        now: Instant,
    ) -> Result<(), LockError> {
        let requested_resource = (target, owner, now);

        if let Some(existing_lock) = self.locks.get(&requested_resource.0) {
            if existing_lock.owner != owner && !self.is_expired(existing_lock, now)  {
                return Err(LockError::AlreadyLocked { owner: existing_lock.owner.clone(), })
            }
        }

        self.locks.insert(requested_resource.0, LockInfo {
            owner: owner.to_string(),
            last_activity: now
        });
        Ok(())
    }

    /// Renova a atividade de um lock existente (chamado quando o agente edita o bloco).
    ///
    /// Regras:
    /// - Se não existe lock ou já expirou (remova se expirou) -> `Err(LockError::NotLocked)`.
    /// - Se pertence a outro `owner` -> `Err(LockError::NotOwner { owner })`.
    /// - Se pertence a `owner` e está ativo -> atualiza `last_activity = now` e retorna `Ok(())`.
    pub fn touch(
        &mut self,
        target: &LockTarget,
        owner: &str,
        now: Instant,
    ) -> Result<(), LockError> {
        let requested_resource = (target, owner, now);

        if let Some(lock) = self.locks.get(requested_resource.0) {
            if self.is_expired(lock, now) {
                self.locks.remove(requested_resource.0);
                Err(LockError::NotLocked)
            } else if lock.owner != owner {
                Err(LockError::NotOwner { owner: lock.owner.clone() })
            } else {
                self.locks.insert(target.clone(), LockInfo {
                    owner: owner.to_string(),
                    last_activity: now
                });
                Ok(())
            }
        } else {
            Err(LockError::NotLocked)
        }
    }

    /// Libera explicitamente um lock (`unlock`).
    ///
    /// Regras:
    /// - Se não existe lock ou já expirou (remova se expirou) -> `Err(LockError::NotLocked)`.
    /// - Se pertence a outro `owner` -> `Err(LockError::NotOwner { owner })`.
    /// - Se pertence a `owner` e está ativo -> remove o lock e retorna `Ok(())`.
    pub fn release(
        &mut self,
        target: &LockTarget,
        owner: &str,
        now: Instant,
    ) -> Result<(), LockError> {
        let requested_resource = (target, owner, now);
        
        if let Some(lock) = self.locks.get(requested_resource.0) {
            if self.is_expired(lock, now) {
                self.locks.remove(requested_resource.0);
                Err(LockError::NotLocked)
            } else if lock.owner != owner {
                Err(LockError::NotOwner { owner: lock.owner.clone() })
            } else {
                self.locks.remove(requested_resource.0);
                Ok(())
            }
        } else {
            Err(LockError::NotLocked)
        }
    }

    /// Helper pronto: remove locks expirados e retorna os locks ativos (usado pela UI).
    pub fn active_locks(&mut self, now: Instant) -> Vec<(LockTarget, String)> {
        let ttl = self.ttl;
        self.locks
            .retain(|_, info| now.saturating_duration_since(info.last_activity) < ttl);
        self.locks
            .iter()
            .map(|(target, info)| (target.clone(), info.owner.clone()))
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tex_target(block_id: &str) -> LockTarget {
        LockTarget::TexBlock {
            file_path: "main.tex".into(),
            block_id: block_id.into(),
        }
    }

    #[test]
    fn acquire_and_block_other_owner() {
        let mut mgr = LockManager::with_default_ttl();
        let t0 = Instant::now();
        let target = tex_target("blk_1");

        assert_eq!(mgr.acquire(target.clone(), "agent-a", t0), Ok(()));
        assert_eq!(
            mgr.acquire(target.clone(), "agent-b", t0 + Duration::from_secs(10)),
            Err(LockError::AlreadyLocked {
                owner: "agent-a".into()
            })
        );
    }

    #[test]
    fn same_owner_can_reacquire_and_different_blocks_do_not_conflict() {
        let mut mgr = LockManager::with_default_ttl();
        let t0 = Instant::now();

        assert_eq!(mgr.acquire(tex_target("blk_1"), "agent-a", t0), Ok(()));
        assert_eq!(
            mgr.acquire(tex_target("blk_1"), "agent-a", t0 + Duration::from_secs(60)),
            Ok(())
        );
        assert_eq!(mgr.acquire(tex_target("blk_2"), "agent-b", t0), Ok(()));
    }

    #[test]
    fn lock_expires_after_3_minutes_of_inactivity() {
        let mut mgr = LockManager::with_default_ttl();
        let t0 = Instant::now();
        let target = LockTarget::File {
            file_path: "refs.bib".into(),
        };

        assert_eq!(mgr.acquire(target.clone(), "agent-a", t0), Ok(()));

        // Após 3 minutos (180s), outro agente pode assumir o lock
        let t_expired = t0 + Duration::from_secs(180);
        assert_eq!(mgr.acquire(target.clone(), "agent-b", t_expired), Ok(()));
        assert_eq!(mgr.active_locks(t_expired).len(), 1);
    }

    #[test]
    fn touch_extends_inactivity_window() {
        let mut mgr = LockManager::with_default_ttl();
        let t0 = Instant::now();
        let target = tex_target("blk_1");

        assert_eq!(mgr.acquire(target.clone(), "agent-a", t0), Ok(()));

        // Aos 120s, agent-a edita o bloco -> renova TTL por mais 180s (até 300s)
        assert_eq!(
            mgr.touch(&target, "agent-a", t0 + Duration::from_secs(120)),
            Ok(())
        );

        // Aos 200s, ainda deve estar bloqueado para agent-b
        assert_eq!(
            mgr.acquire(target.clone(), "agent-b", t0 + Duration::from_secs(200)),
            Err(LockError::AlreadyLocked {
                owner: "agent-a".into()
            })
        );
    }

    #[test]
    fn release_only_works_for_owner_and_frees_target() {
        let mut mgr = LockManager::with_default_ttl();
        let t0 = Instant::now();
        let target = tex_target("blk_1");

        assert_eq!(mgr.acquire(target.clone(), "agent-a", t0), Ok(()));
        assert_eq!(
            mgr.release(&target, "agent-b", t0 + Duration::from_secs(5)),
            Err(LockError::NotOwner {
                owner: "agent-a".into()
            })
        );
        assert_eq!(
            mgr.release(&target, "agent-a", t0 + Duration::from_secs(10)),
            Ok(())
        );
        assert_eq!(
            mgr.release(&target, "agent-a", t0 + Duration::from_secs(11)),
            Err(LockError::NotLocked)
        );
        assert_eq!(
            mgr.acquire(target, "agent-b", t0 + Duration::from_secs(12)),
            Ok(())
        );
    }
}
