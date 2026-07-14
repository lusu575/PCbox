from __future__ import annotations

import unittest

from app.runtime_core import AuthenticationError, BearerTokenAuth, derive_legado_link_token


class LegadoLinkAuthenticationTests(unittest.TestCase):
    def test_cross_runtime_derivation_vector(self) -> None:
        self.assertEqual(
            "WmMQUkJKqd266DxoShEm-jRTH79aYNK9yx3q_mUFJlM",
            derive_legado_link_token("test-secret"),
        )

    def test_scoped_link_token_is_accepted(self) -> None:
        auth = BearerTokenAuth("test-secret")
        auth.require_legado_link(derive_legado_link_token("test-secret"))

    def test_admin_bearer_value_is_not_a_valid_link_token(self) -> None:
        auth = BearerTokenAuth("test-secret")
        with self.assertRaises(AuthenticationError):
            auth.require_legado_link("test-secret")


if __name__ == "__main__":
    unittest.main()
