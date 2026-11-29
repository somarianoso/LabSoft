ALTER TABLE papeis_usuario DROP CONSTRAINT papeis_usuario_papel_check;
ALTER TABLE papeis_usuario ADD CONSTRAINT papeis_usuario_papel_check
    CHECK (papel IN ('atleta', 'profissional', 'moderador', 'administrador'));
