from selenium.webdriver.common.by import By
from selenium.webdriver.support import expected_conditions as EC

from selenium_support import SeleniumScenario, URL_APP


class TestHistoriaModeradorPreview(SeleniumScenario):
    def test_moderador_pre_visualiza_video_pendente(self):
        self.login_demo("moderador.demo@wellflix.test", "Moderador")
        self.driver.get(URL_APP.rstrip("/") + "/moderador")

        preview = self.wait.until(
            EC.element_to_be_clickable(
                (
                    By.CSS_SELECTOR,
                    '.review-card button.preview',
                )
            )
        )
        expected_title = preview.get_attribute("aria-label").removeprefix("Pré-visualizar ")
        preview.click()

        title = self.wait.until(
            EC.visibility_of_element_located(
                (By.CSS_SELECTOR, '[data-testid="video-title"]')
            )
        )
        self.assertEqual(title.text, expected_title)
        self.wait.until(EC.visibility_of_element_located((By.CSS_SELECTOR, "dialog[open] video[controls]")))


if __name__ == "__main__":
    import unittest

    unittest.main(verbosity=2)
