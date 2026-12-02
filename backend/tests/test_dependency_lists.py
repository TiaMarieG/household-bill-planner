import tomllib
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]


def requirement_lines(path: Path) -> list[str]:
    return [
        line.strip()
        for line in path.read_text().splitlines()
        if line.strip() and not line.strip().startswith(("#", "-"))
    ]


def test_pyproject_and_requirements_list_the_same_packages():
    """Vercel installs from pyproject.toml and local setup and CI from requirements.txt; they must agree."""
    pyproject = tomllib.loads((BACKEND / "pyproject.toml").read_text())

    assert sorted(pyproject["project"]["dependencies"]) == sorted(requirement_lines(BACKEND / "requirements.txt"))
