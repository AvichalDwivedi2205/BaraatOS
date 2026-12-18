"""Build a Python 3.12 x86_64 Lambda ZIP locally. No AWS credentials or SDK calls."""

import subprocess
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

BASE = Path(__file__).resolve().parents[1]
SOURCES = (
    "aws/handler.py",
    "contracts.py",
    "seating.py",
    "verifier.py",
    "vertex.py",
    "workflow.py",
)
# Below both decimal and binary interpretations of Lambda's 250 MB quota.
MAX_EXPANDED_BYTES = 249_000_000


def requirements() -> bytes:
    return subprocess.check_output(
        [
            "uv",
            "export",
            "--offline",
            "--frozen",
            "--no-dev",
            "--no-emit-project",
            "--no-annotate",
            "--no-header",
            "--prune",
            "google-genai",
            "--prune",
            "uvicorn",
            "--prune",
            "fastapi",
        ],
        cwd=BASE,
    )


def bundle(deps: Path, target: Path) -> int:
    files = {Path(src).name: BASE / src for src in SOURCES}
    for path in deps.rglob("*"):
        if not path.is_file():
            continue
        relative = path.relative_to(deps)
        if (
            relative.parts[0] == "bin"
            or relative.parts[0].startswith(".")
            or "__pycache__" in relative.parts
            or path.suffix == ".pyc"
        ):
            continue
        if relative.as_posix() in files or not path.resolve().is_relative_to(
            deps.resolve()
        ):
            raise ValueError("Unsafe archive member")
        files[relative.as_posix()] = path
    total = sum(path.stat().st_size for path in files.values())
    if total > MAX_EXPANDED_BYTES:
        raise ValueError("Package exceeds the expanded ZIP allowance. Do not deploy.")
    with ZipFile(target, "w") as archive:
        for name, path in sorted(files.items()):
            entry = ZipInfo(name)
            entry.create_system = 3
            entry.external_attr = (0o100755 if ".so" in path.name else 0o100644) << 16
            archive.writestr(
                entry, path.read_bytes(), compress_type=ZIP_DEFLATED, compresslevel=6
            )
    return total


def package(target: Path):
    target.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=target.parent) as directory:
        work = Path(directory)
        deps = work / "packages"
        lock = work / "requirements.txt"
        lock.write_bytes(requirements())
        subprocess.run(
            [
                "uv",
                "pip",
                "install",
                "--target",
                str(deps),
                "--python-platform",
                "x86_64-manylinux_2_34",
                "--python-version",
                "3.12",
                "--only-binary",
                ":all:",
                "--require-hashes",
                "--no-deps",
                "--no-installer-metadata",
                "--link-mode",
                "copy",
                "-r",
                str(lock),
            ],
            check=True,
            cwd=BASE,
        )
        built = work / "planner.zip"
        expanded = bundle(deps, built)
        built.replace(target)
        print(
            f"{target}\n{target.stat().st_size} compressed bytes, {expanded} expanded bytes"
        )
        print(f"SHA256 {sha256(target.read_bytes()).hexdigest()}")


if __name__ == "__main__":
    package(BASE / "aws" / "dist" / "planner.zip")
