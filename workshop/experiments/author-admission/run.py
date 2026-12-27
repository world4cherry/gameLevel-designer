"""Run private presealed static checks. Output directories are append-only by run id."""
import argparse
import sys
from pathlib import Path

if __name__ == '__main__':
    sys.dont_write_bytecode = True
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from evidence import Run, now, write

    parser = argparse.ArgumentParser()
    parser.add_argument('zip', type=Path)
    parser.add_argument('sha256', help='Trusted external digest, independently supplied')
    parser.add_argument('tag', help='New lowercase run id; reuse is rejected')
    parser.add_argument('--suite', choices=('catalog', 'contracts', 'review', 'transfer', 'all'),
                        default='all')
    args = parser.parse_args()
    run = Run(args.zip.resolve(strict=True), args.sha256.lower(), args.tag, args.suite)
    try:
        run.prepare()
        if args.suite in ('catalog', 'all'):
            from catalog import catalog
            catalog(run)
        if args.suite != 'catalog':
            run.attach_fixture()
        if args.suite in ('contracts', 'all'):
            from design import contracts
            contracts(run)
        if args.suite in ('review', 'all'):
            from review import review
            from geometry import geometry
            review(run)
            geometry(run)
        if args.suite in ('transfer', 'all'):
            from transfer import transfer
            transfer(run)
        sys.exit(run.finish())
    except Exception as err:
        write(run.out / 'interrupted.json', {'utc': now(), 'completed': run.entries,
                                             'reason': f'{type(err).__name__}: {err}'})
        raise

