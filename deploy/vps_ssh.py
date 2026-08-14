#!/usr/bin/env python3
"""Minimal VPS SSH exec helper (paramiko). Reads creds from local file, NOT chat.
Usage: python vps_ssh.py "<command>"
Returns combined stdout/stderr.
"""
import sys, os, json

CRED = r"C:/Users/USER/.vps_creds.txt"

def load_creds():
    d = {}
    with open(CRED) as f:
        for line in f:
            line = line.strip()
            if "=" in line and not line.startswith("#"):
                k, v = line.split("=", 1)
                d[k.strip()] = v.strip()
    return d

def main():
    cmd = sys.argv[1] if len(sys.argv) > 1 else "echo hello"
    creds = load_creds()
    host = creds.get("host")
    user = creds.get("user")
    pw = creds.get("password")
    import paramiko
    c = paramiko.SSHClient()
    c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    c.connect(host, port=22, username=user, password=pw, timeout=30)
    stdin, stdout, stderr = c.exec_command(cmd, timeout=600)
    out = stdout.read().decode(errors="replace")
    err = stderr.read().decode(errors="replace")
    c.close()
    sys.stdout.write(out)
    if err:
        sys.stdout.write("\n[ERR]\n" + err)

if __name__ == "__main__":
    main()
