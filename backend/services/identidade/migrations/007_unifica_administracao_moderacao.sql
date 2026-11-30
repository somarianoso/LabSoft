INSERT INTO papeis_usuario (usuario_id, papel, data_criacao)
SELECT usuario_id, 'moderador', data_criacao
FROM papeis_usuario
WHERE papel = 'administrador'
ON CONFLICT (usuario_id, papel) DO NOTHING;

DELETE FROM papeis_usuario WHERE papel = 'administrador';

ALTER TABLE papeis_usuario DROP CONSTRAINT papeis_usuario_papel_check;
ALTER TABLE papeis_usuario ADD CONSTRAINT papeis_usuario_papel_check
    CHECK (papel IN ('atleta', 'profissional', 'moderador'));
