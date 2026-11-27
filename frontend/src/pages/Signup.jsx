import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { img } from "../data/content.js";
import { loginAthlete, registerAthlete } from "../services/auth.js";

export default function Signup({ mode = "signup", go, onSuccess }) {
  const isLogin = mode === "login";
  const [formData, setFormData] = useState({
    name: "",
    cpf: "",
    email: "",
    password: "",
    role: "atleta",
  });
  const [errors, setErrors] = useState({});
  const invalidFields = Object.keys(errors);
  const [feedback, setFeedback] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleChange = (event) => {
    const { name, value } = event.target;
    setFormData((current) => ({ ...current, [name]: value }));
    setErrors(current => Object.fromEntries(Object.entries(current).filter(([field]) => field !== name)));
    setFeedback(null);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (isSubmitting) return;

    const errors = {};
    if (!isLogin) {
      const name = formData.name.trim();
      if (name.length < 2 || name.length > 120) errors.name = "Informe um nome com 2 a 120 caracteres.";
      if (!/^\d{11}$/.test(formData.cpf.replace(/[.\s-]/g, ""))) errors.cpf = "Informe os 11 dígitos do CPF.";
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email.trim()) || formData.email.trim().length > 254) errors.email = "Informe um e-mail válido.";
    if (!formData.password) errors.password = "Digite sua senha.";
    else if (!isLogin && (formData.password.length < 8 || formData.password.length > 128)) errors.password = "Use uma senha de 8 a 128 caracteres.";
    const fields = Object.keys(errors);
    setErrors(errors);
    if (fields.length) {
      setFeedback({ type: "error", message: fields.length === 1 ? errors[fields[0]] : "Preencha todos os campos obrigatórios." });
      event.currentTarget.elements[fields[0]].focus();
      return;
    }
    setIsSubmitting(true);
    try {
      if (isLogin) {
        const response = await loginAthlete(formData);
        onSuccess?.({
          accessToken: response.access_token,
          role: response.usuario.papel,
          user: {
            id: response.usuario.id,
            name: response.usuario.nome_completo,
            email: response.usuario.email,
            roles: response.usuario.papeis || [response.usuario.papel],
          },
        });
      } else {
        const athlete = await registerAthlete(formData);
        setFeedback({
          type: "success",
          message: `Cadastro realizado com sucesso para ${athlete.nome_completo}.`,
        });
      }
    } catch (error) {
      if (error.code === "INVALID_CREDENTIALS") {
        setErrors({ email: "Confira o e-mail informado.", password: "Confira a senha informada." });
      } else if (error.code === "FORBIDDEN" && isLogin) {
        setErrors({ role: "Selecione um perfil associado à sua conta." });
      } else if (error.code === "CONFLICT" && !isLogin) {
        setErrors({ email: "Confira o e-mail cadastrado.", cpf: "Confira o CPF cadastrado." });
      }
      setFeedback({
        type: "error",
        message:
          error instanceof Error
            ? error.message
            : "Não foi possível concluir a solicitação.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="signup">
      <div
        className="signup-art"
        style={{ backgroundImage: `url(${img.athlete})` }}
      >
        <button className="logo">◉ WellFlix</button>
        <div>
          <h1>
            Consistência ganha
            <br />
            quando direção e<br />
            movimento jogam juntos.
          </h1>
          <span>Conteúdo certificado para resultados reais.</span>
        </div>
      </div>
      <form className="signup-form" onSubmit={handleSubmit} noValidate>
        <div className="tabs">
          <button
            className={isLogin ? "selected" : ""}
            type="button"
            onClick={() => go("login")}
          >
            Entrar
          </button>
          <button
            className={isLogin ? "" : "selected"}
            type="button"
            onClick={() => go("cadastro")}
          >
            Criar conta
          </button>
        </div>
        <h2>{isLogin ? "Entre para continuar" : "Que bom ter você aqui"}</h2>
        <p>
          {isLogin
            ? "Acesse sua conta para acompanhar sua evolução."
            : "Entre para continuar sua evolução."}
        </p>
        {!isLogin && (
          <label htmlFor="signup-name">
            Nome completo
            <input
              id="signup-name"
              name="name"
              type="text"
              placeholder="Seu nome"
              value={formData.name}
              onChange={handleChange}
              required
              aria-invalid={invalidFields.includes("name")}
              aria-describedby={errors.name ? "name-error" : undefined}
            />
            {errors.name && <small className="field-error" id="name-error">{errors.name}</small>}
          </label>
        )}
        {!isLogin && (
          <label htmlFor="signup-cpf">
            CPF
            <input
              id="signup-cpf"
              name="cpf"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              placeholder="000.000.000-00"
              maxLength={14}
              value={formData.cpf}
              onChange={handleChange}
              required
              aria-invalid={invalidFields.includes("cpf")}
              aria-describedby={errors.cpf ? "cpf-error" : undefined}
            />
            {errors.cpf && <small className="field-error" id="cpf-error">{errors.cpf}</small>}
          </label>
        )}
        <label htmlFor={isLogin ? "login-email" : "signup-email"}>
          E-mail
          <input
            id={isLogin ? "login-email" : "signup-email"}
            name="email"
            type="email"
            placeholder="voce@email.com"
            value={formData.email}
            onChange={handleChange}
            required
            aria-invalid={invalidFields.includes("email")}
            aria-describedby={errors.email ? "email-error" : undefined}
            />
            {errors.email && <small className="field-error" id="email-error">{errors.email}</small>}
        </label>
        <label htmlFor={isLogin ? "login-password" : "signup-password"}>
          Senha
          <input
            id={isLogin ? "login-password" : "signup-password"}
            name="password"
            type="password"
            placeholder="••••••••"
            value={formData.password}
            onChange={handleChange}
            required
            aria-invalid={invalidFields.includes("password")}
            aria-describedby={errors.password ? "password-error" : undefined}
            />
            {errors.password && <small className="field-error" id="password-error">{errors.password}</small>}
        </label>
        {!isLogin && (
          <label className="creator-check" htmlFor="signup-creator">
            <input id="signup-creator" type="checkbox" checked={formData.role === "profissional"}
              onChange={event => { const role = event.target.checked ? "profissional" : "atleta"; setFormData(current => ({ ...current, role })); }} />
            Quero me cadastrar como profissional
          </label>
        )}
        {isLogin && (
          <label htmlFor="login-role">
            Entrar como
            <select
              id="login-role"
              name="role"
              aria-invalid={Boolean(errors.role)}
              aria-describedby={errors.role ? "role-error" : undefined}
              value={formData.role}
              onChange={handleChange}
            >
              <option value="atleta">Atleta</option>
              <option value="profissional">Profissional</option>
              <option value="moderador">Moderador</option>
            </select>
            {errors.role && <small className="field-error" id="role-error">{errors.role}</small>}
          </label>
        )}
        <button
          className="green"
          type="submit"
          data-testid={isLogin ? "login-submit" : "signup-submit"}
          disabled={isSubmitting}
        >
          {isSubmitting
            ? "Aguarde..."
            : isLogin
              ? "Entrar"
              : "Cadastrar"}{" "}
          <ArrowUpRight size={13} />
        </button>
        {feedback && (
          <p
            id="signup-feedback"
            className={`feedback feedback--${feedback.type}`}
            role={feedback.type === "error" ? "alert" : "status"}
          >
            {feedback.message}
          </p>
        )}
      </form>
    </main>
  );
}
