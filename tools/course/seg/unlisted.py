"""Run a hole-picture script for a course that is not in courses/courses.json (kept out of the game while it is an experiment).

    python seg/unlisted.py <key> <script.py> [args...]

hole_images.course_list() gets a stand-in entry for <key> (its name from course.py, pars, and the engine grid from ROAD_AREA at 2 m, as every
course's engine.gr is), so hole_images.py, compare.py and the like can draw it. courses.json is not touched.
"""
import importlib.util
import os
import runpy
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
TOOLS = os.path.join(HERE, '..')
sys.path.insert(0, TOOLS)
sys.path.insert(0, HERE)


def stub(key):
    spec = importlib.util.spec_from_file_location('cp', os.path.join(TOOLS, 'courses', key, 'course.py'))
    c = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(c)
    e0, n0, e1, n1 = c.ROAD_AREA
    return dict(key=key, name=c.NAME, short=c.NAME, pars=list(c.PAR), alpha=True,
                engine=dict(fescue=True, longRough=True, z0=getattr(c, 'Z0', 200), gr=dict(e0=e0, n0=n0, res=2, W=(e1 - e0) // 2, H=(n1 - n0) // 2)), scene={})


def main():
    key, script = sys.argv[1], sys.argv[2]
    import hole_images
    real = hole_images.course_list

    def course_list():
        d = real()
        return d if any(x['key'] == key for x in d) else d + [stub(key)]
    hole_images.course_list = course_list
    sys.argv = [script] + sys.argv[3:]
    if os.path.basename(script) == 'hole_images.py':   # run the patched module itself (run_path would define a fresh, unpatched course_list)
        return hole_images.main()
    runpy.run_path(script if os.path.exists(script) else os.path.join(TOOLS, script), run_name='__main__')


if __name__ == '__main__':
    main()
