from pathlib import Path

from selenium.webdriver.common.by import By
from selenium.webdriver.support import expected_conditions as EC

from selenium_support import SeleniumScenario


class TestHistoriaProfissionalUpload(SeleniumScenario):
    video_path = Path(__file__).resolve().parents[1] / "tests" / "fixtures" / "amostra.mp4"

    def test_profissional_envia_video_para_aprovacao(self):
        self.login_demo("caio.demo@wellflix.test", "Profissional")
        self.click((By.XPATH, "//nav//button[normalize-space()='Estúdio do criador']"))
        self.wait.until(
            EC.visibility_of_element_located(
                (By.XPATH, "//h1[normalize-space()='Estúdio do criador']")
            )
        )

        self.upload_file((By.ID, "video-file"), self.video_path)
        self.type_text((By.ID, "video-title"), "Mobilidade para corrida")
        self.wait.until(EC.presence_of_element_located((By.XPATH, "//select[@id='video-category']/option[.='Yoga']")))
        self.select_option((By.ID, "video-category"), "Yoga")
        self.type_text(
            (By.ID, "video-description"),
            "Sequência de mobilidade para preparar o corpo antes da corrida.",
        )
        self.click((By.CSS_SELECTOR, '[data-testid="upload-submit"]'))

        feedback = self.wait.until(
            EC.visibility_of_element_located((By.CSS_SELECTOR, '[role="status"]'))
        )
        self.assertEqual(
            feedback.text, "Mobilidade para corrida enviado para aprovação."
        )
        self.assertEqual(
            self.driver.find_element(By.CSS_SELECTOR, '[data-testid="upload-state"]').text,
            "Em análise",
        )

        self.click((By.XPATH, "//nav//button[normalize-space()='Meu perfil']"))
        self.wait.until(
            EC.visibility_of_element_located(
                (By.XPATH, "//h1[contains(., 'Caio Mendes')]")
            )
        )
        self.assertFalse(
            self.driver.find_elements(
                By.XPATH, "//button[contains(., 'Seguir profissional')]"
            )
        )


if __name__ == "__main__":
    import unittest

    unittest.main(verbosity=2)
